// Intl's formatters, each made once per locale and options: making one costs many times what using it does,
// and a page of records asks for hundreds.

const made = new Map<unknown, Map<string, unknown>>();
let zone = NaN;

/** The formatter of that kind for `locale` and `opts`, made the first time it is asked for. */
export function kept<O extends object, F>(kind: new (locale?: string, opts?: O) => F, locale: string, opts?: O): F {
  // a formatter keeps the time zone it was made in: a computer that travels, or changes its clocks, makes new ones
  const now = new Date().getTimezoneOffset();
  if (now !== zone) {
    zone = now;
    made.clear();
  }
  let of = made.get(kind);
  if (!of) made.set(kind, (of = new Map()));
  const key = opts ? `${locale} ${JSON.stringify(opts)}` : locale;
  let one = of.get(key) as F | undefined;
  if (!one) of.set(key, (one = new kind(locale, opts)));
  return one;
}
