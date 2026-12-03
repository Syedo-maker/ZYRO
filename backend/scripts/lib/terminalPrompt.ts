/**
 * Questions in the terminal for the platform admin command (scripts/platform-admin.ts). A hidden
 * answer (a password, a connection string) is read key by key with nothing shown, not even stars,
 * so it never appears on screen, in the shell's history or in a log. Answers are never read from a
 * pipe or a file: the command refuses to run without a real terminal.
 */
import type { ReadStream } from "node:tty";

export class PromptCancelled extends Error {}

function requireTerminal(input: NodeJS.ReadStream): asserts input is NodeJS.ReadStream & ReadStream {
  if (!input.isTTY) throw new PromptCancelled("This command needs a real terminal window. It never reads answers from a pipe or a file. Nothing was changed.");
}

/** One answer, typed and confirmed with Enter. `hidden` shows nothing while typing. */
export function ask(question: string, { hidden = false } = {}, input: NodeJS.ReadStream = process.stdin, output: NodeJS.WriteStream = process.stdout): Promise<string> {
  requireTerminal(input);
  output.write(question);
  return new Promise((resolve, reject) => {
    let answer = "";
    const wasRaw = input.isRaw;
    input.setRawMode(true);
    input.setEncoding("utf8");
    input.resume();
    const done = (fn: () => void) => {
      input.removeListener("data", onData);
      input.setRawMode(wasRaw);
      input.pause();
      output.write("\n");
      fn();
    };
    const onData = (chunk: string) => {
      // Arrow and function keys arrive as escape sequences: ignored. Escape alone cancels.
      if (chunk.length > 1 && chunk.startsWith("\u001b")) return;
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return done(() => resolve(answer));
        if (ch === "\u0003" || ch === "\u001b") return done(() => reject(new PromptCancelled("Cancelled. Nothing was changed.")));
        if (ch === "\u007f" || ch === "\b") {
          if (answer.length > 0) {
            answer = answer.slice(0, -1);
            if (!hidden) output.write("\b \b");
          }
          continue;
        }
        if (ch < " ") continue; // other control keys
        answer += ch;
        if (!hidden) output.write(ch);
      }
    };
    input.on("data", onData);
  });
}
