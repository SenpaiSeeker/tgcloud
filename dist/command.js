const COMMAND_RE = /^\/([A-Za-z0-9_]{1,32})(?:@([A-Za-z0-9_]{1,64}))?(?:\s+([\s\S]*))?$/;
/** Parses `/cmd@bot args` from message text. Returns undefined if it is not a command. */
export function parse_command(text) {
    if (typeof text !== 'string' || text.length === 0 || text[0] !== '/')
        return undefined;
    const match = COMMAND_RE.exec(text);
    if (!match)
        return undefined;
    const info = {
        name: (match[1] ?? '').toLowerCase(),
        args: match[3] ?? '',
        raw: text,
    };
    if (match[2])
        info.mention = match[2].toLowerCase();
    return info;
}
/** Splits an argument string by whitespace, respecting simple quotes ("a b" 'c d'). */
export function split_args(args) {
    const out = [];
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let match;
    while ((match = re.exec(args)) !== null) {
        out.push(match[1] ?? match[2] ?? match[3] ?? '');
    }
    return out;
}
