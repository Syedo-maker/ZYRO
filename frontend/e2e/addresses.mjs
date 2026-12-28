// Where a browser spec sends its requests: WEB (the web app) and API_ROOT (the e2e API server).
// There is no default on purpose. A spec run without them stops here, before it opens a page or calls
// the API, so it never reaches the local servers on the usual ports by accident (28 Dec 2026: a spec
// with its ports written in created a test shop in the owner's local database).
const WHAT = {
  WEB: { thing: 'the web app this spec should test', example: 'http://localhost:5174' },
  API_ROOT: { thing: 'the API this spec should use', example: 'http://localhost:5001' },
}

export function requiredAddress(name) {
  const value = process.env[name]
  if (value) return value
  const { thing, example } = WHAT[name] ?? { thing: name, example: 'http://localhost:<port>' }
  throw new Error(
    `${name} is not set. Give the address of ${thing}, for example ${name}=${example} node e2e/<spec>.e2e.mjs ` +
      '(CI and the test scripts set both WEB and API_ROOT). There is no default, so a spec never reaches a server you did not choose.',
  )
}
