// The daemon's sentence with its command drawn as one: a command that breaks in the middle is typed wrong.

export function Told({ text }: { text: string }) {
  return (
    <>
      {text.split("`").map((part, i) =>
        i % 2 ? (
          <code key={i} className="lm-cs-code" dir="ltr">
            {part}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}
