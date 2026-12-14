/** Red banner. Uses the shop's own product photo when one exists; no stock or reference artwork. */
export function Hero({ imageUrl }: { imageUrl: string | null }) {
  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary to-primary-hover p-5 text-white shadow-md">
      <div className="relative z-10 max-w-[60%]">
        <h1 className="font-display text-2xl font-bold leading-tight sm:text-3xl">Fresh Meat Delivered to Your Home</h1>
        <p className="mt-2 text-sm text-white/85">Cut to order at your Jovanne’s branch.</p>
      </div>
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="absolute inset-y-0 right-0 h-full w-[45%] object-cover opacity-90 [mask-image:linear-gradient(to_right,transparent,black_40%)]" />
      )}
    </section>
  );
}
