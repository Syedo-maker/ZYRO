import { resolveTxt } from "node:dns/promises";
import { env } from "../config/env";
import { Errors } from "../errors/AppError";
import { logger } from "./logger";

export interface DnsRecord {
  type: "A" | "CNAME" | "TXT";
  /** The whole name, such as www.example.com. */
  name: string;
  value: string;
  /** Whether it is there already. */
  found: boolean;
  /** Without it the shop still opens. */
  optional?: boolean;
}

/** Where the web app is hosted: it answers for a shop's domain, and makes and renews its HTTPS certificate. */
export interface DomainHost {
  /** Starts answering for a domain. Asking twice is fine. */
  add(domain: string): Promise<void>;
  remove(domain: string): Promise<void>;
  /** Whether the domain reaches the web app with HTTPS, and the DNS records that make it so. */
  state(domain: string): Promise<{ ready: boolean; apex: string; records: DnsRecord[] }>;
  /** The TXT records at a name. */
  txt(name: string): Promise<string[]>;
}

interface VercelDomain {
  name: string;
  apexName: string;
  verified: boolean;
  verification?: { type: string; domain: string; value: string }[];
}
interface VercelConfig {
  misconfigured: boolean;
  recommendedIPv4?: { rank: number; value: string[] | string }[];
  recommendedCNAME?: { rank: number; value: string }[];
}

const first = <T,>(list: { rank: number; value: T }[] | undefined) => [...(list ?? [])].sort((a, b) => a.rank - b.rank)[0]?.value;

/** Vercel, through its REST API. The token is ZYRO's own and is never logged. */
function vercel(token: string, project: string, team: string): DomainHost {
  async function call<T>(method: string, path: string, query: Record<string, string> = {}, body?: object): Promise<{ status: number; body: T }> {
    const params = new URLSearchParams({ ...query, ...(team ? { teamId: team } : {}) });
    let res: Response;
    try {
      res = await fetch(`https://api.vercel.com${path}?${params}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw Errors.serviceUnavailable("Domains cannot be checked right now. Try again in a few minutes.");
    }
    if (res.status === 401 || res.status === 402 || res.status === 429 || res.status >= 500) {
      logger.error({ status: res.status, path }, "the web host refused a request about a shop's domain");
      throw Errors.serviceUnavailable("Domains cannot be checked right now. Try again in a few minutes.");
    }
    return { status: res.status, body: (await res.json().catch(() => ({}))) as T };
  }
  const ours = `/v9/projects/${encodeURIComponent(project)}/domains`;
  const read = (domain: string) => call<VercelDomain>("GET", `${ours}/${domain}`);
  const post = (body: object) => call<VercelDomain>("POST", `/v10/projects/${encodeURIComponent(project)}/domains`, {}, body);

  return {
    async add(domain) {
      let added = await post({ name: domain });
      if (added.status === 409) added = await read(domain); // here already
      if (added.status !== 200) throw Errors.conflict("This domain is in use somewhere else. Remove it there first, then try again.");
      // example.com also answers at www.example.com, which sends people to it.
      if (added.body.apexName === domain) await post({ name: `www.${domain}`, redirect: domain, redirectStatusCode: 308 });
    },
    async remove(domain) {
      await call("DELETE", `${ours}/www.${domain}`);
      await call("DELETE", `${ours}/${domain}`);
    },
    async state(domain) {
      const [at, config] = await Promise.all([read(domain), call<VercelConfig>("GET", `/v6/domains/${domain}/config`, { projectIdOrName: project })]);
      if (at.status !== 200 || config.status !== 200) return { ready: false, apex: domain, records: [] };
      const verified = at.body.verified || (await call<VercelDomain>("POST", `${ours}/${domain}/verify`)).body.verified === true;
      const found = !config.body.misconfigured;
      const { apexName: apex } = at.body;
      const ip = first(config.body.recommendedIPv4);
      const name = first(config.body.recommendedCNAME)?.replace(/\.$/, "");
      const records: DnsRecord[] = [];
      if (apex === domain) {
        if (ip) records.push({ type: "A", name: domain, value: Array.isArray(ip) ? ip[0] : ip, found });
        if (name) records.push({ type: "CNAME", name: `www.${domain}`, value: name, found: false, optional: true });
      } else if (name) records.push({ type: "CNAME", name: domain, value: name, found });
      if (!verified) for (const v of at.body.verification ?? []) if (v.type === "TXT") records.push({ type: "TXT", name: v.domain, value: v.value, found: false });
      return { ready: verified && found, apex, records };
    },
    txt: async (name) => (await resolveTxt(name).catch(() => [])).map((parts) => parts.join("")),
  };
}

let override: DomainHost | undefined;
/** Tests only. */
export function setDomainHost(host: DomainHost | undefined) {
  override = host;
}

/** Null when this installation has no way to serve a shop on its own domain; then no plan offers it. */
export function domainHost(): DomainHost | null {
  if (override) return override;
  const { token, project, team } = env.domains;
  return token && project ? vercel(token, project, team) : null;
}
