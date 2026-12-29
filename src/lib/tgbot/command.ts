export interface CommandInfo {
  /** Lowercased command name without the slash, e.g. `start`. */
  name: string;
  /** Everything after the command and its whitespace, trimmed at the start. */
  args: string;
  /** Original full text. */
  raw: string;
  /** Bot username from `/cmd@bot`, lowercased, if present. */
  mention?: string;
}

const COMMAND_RE = /^\/([A-Za-z0-9_]{1,32})(?:@([A-Za-z0-9_]{1,64}))?(?:\s+([\s\S]*))?$/;

/** Parses `/cmd@bot args` from message text. Returns undefined if it is not a command. */
export function parse_command(text: string | undefined | null): CommandInfo | undefined {
  if (typeof text !== 'string' || text.length === 0 || text[0] !== '/') return undefined;
  const match = COMMAND_RE.exec(text);
  if (!match) return undefined;
  const info: CommandInfo = {
    name: (match[1] ?? '').toLowerCase(),
    args: match[3] ?? '',
    raw: text,
  };
  if (match[2]) info.mention = match[2].toLowerCase();
  return info;
}

/** Splits an argument string by whitespace, respecting simple quotes ("a b" 'c d'). */
export function split_args(args: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(args)) !== null) {
    out.push(match[1] ?? match[2] ?? match[3] ?? '');
  }
  return out;
}
