export function SectionHeader({
  label,
  meta = "",
}: {
  label: string;
  meta?: string;
}) {
  return (
    <div className="sh">
      <span className="sh-label">{label}</span>
      <span className="sh-rule" />
      <span className="sh-meta">{meta}</span>
    </div>
  );
}
