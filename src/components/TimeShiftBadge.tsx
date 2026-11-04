type TimeShiftBadgeProps = {
  time: string;
  shiftText?: string;
};

export default function TimeShiftBadge({ time, shiftText }: TimeShiftBadgeProps) {
  return (
    <>
      <div className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs uppercase tracking-[0.25em] text-zinc-700 font-semibold">
        {time} WIB
      </div>
      {shiftText ? (
        <div className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs uppercase tracking-[0.25em] text-zinc-700 font-semibold">
          {shiftText}
        </div>
      ) : null}
    </>
  );
}