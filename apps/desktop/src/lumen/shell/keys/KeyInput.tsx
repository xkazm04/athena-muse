// The one field a key is typed in: masked, unknown to the browser's memory, never spell-checked. Its value lives in
// the field itself and in no state of ours; whoever draws it reads it once with `takeFrom`, which empties it.

import { forwardRef, useImperativeHandle, useRef, type InputHTMLAttributes } from "react";

/** What the field held, which it holds no more. */
export function takeFrom(input: HTMLInputElement | null): string {
  const key = input?.value.trim() ?? "";
  if (input) input.value = "";
  return key;
}

export const KeyInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange"> & { /** Whether something stands in it. */ onFilled?: (filled: boolean) => void }>(function KeyInput(
  { onFilled, ...props },
  outer,
) {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(outer, () => input.current!, []);
  return (
    <input
      {...props}
      ref={input}
      type="password"
      dir="ltr"
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      data-1p-ignore=""
      data-lpignore="true"
      onChange={(e) => onFilled?.(e.currentTarget.value.trim() !== "")}
    />
  );
});
