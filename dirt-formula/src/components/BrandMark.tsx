export function BrandMark({ className }: { className?: string }) {
  return <img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" width={64} height={64} className={className} />;
}
