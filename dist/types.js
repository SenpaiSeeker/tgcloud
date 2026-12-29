/** Framework error with a stable machine-readable code. */
export class TgError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = 'TgError';
        this.code = code;
    }
}
