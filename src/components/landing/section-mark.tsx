/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

/**
 * A section marker for the landing page.
 *
 * Every section opens the same way — mono index, a label, and a hairline that
 * runs to the edge of the column — so the page has one rhythm instead of four
 * different heading treatments. The statement itself is set in the display
 * serif: it is a claim, not a label.
 */
export function SectionMark({
  index,
  label,
  title,
  text,
  id,
  action,
}: {
  index: string;
  label: string;
  title: string;
  text?: string;
  id?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="border-t border-line pt-5">
      <div className="grid grid-cols-12 items-baseline gap-x-6 gap-y-3">
        <p className="measure col-span-12 text-subtle sm:col-span-4">
          {index} <span aria-hidden className="px-2 text-line-strong">/</span> {label}
        </p>
        <div className="col-span-12 sm:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
            <h2
              id={id}
              className="display max-w-[26ch] text-[clamp(1.85rem,4.2vw,3.15rem)] leading-[1.04] text-balance"
            >
              {title}
            </h2>
            {action}
          </div>
          {text && (
            <p className="mt-4 max-w-[56ch] text-[15px] leading-[1.7] text-pretty text-muted">{text}</p>
          )}
        </div>
      </div>
    </header>
  );
}
