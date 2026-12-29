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
/** Parses `/cmd@bot args` from message text. Returns undefined if it is not a command. */
export declare function parse_command(text: string | undefined | null): CommandInfo | undefined;
/** Splits an argument string by whitespace, respecting simple quotes ("a b" 'c d'). */
export declare function split_args(args: string): string[];
