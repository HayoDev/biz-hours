// Part of the type checks that run without the DOM. If some file brings the DOM lib in, the
// line below stops being an error and the check fails.
// @ts-expect-error the DOM is not loaded
export type NoDom = HTMLElement;
