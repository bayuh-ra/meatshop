import Image from 'next/image';
import Link from 'next/link';

const SLANT = '[clip-path:polygon(20%_0,100%_0,100%_100%,0_100%)]';

/** Red banner; the photo has a slanted "knife cut" edge with a gold line. */
export function Hero() {
  return (
    <section className="relative flex min-h-68 items-center overflow-hidden rounded-2xl bg-primary text-primary-foreground md:min-h-75 xl:min-h-95">
      <div className={`absolute inset-y-0 right-0 w-[45.5%] bg-brand-gold md:w-[51.2%] ${SLANT}`} aria-hidden />
      <div className={`absolute inset-y-0 right-0 w-[44%] md:w-1/2 ${SLANT}`}>
        <Image
          src="/images/photos/beef-steak.jpg"
          alt=""
          fill
          priority
          sizes="(min-width: 1280px) 616px, 50vw"
          className="object-cover object-[62%_50%]"
        />
      </div>
      <div className="relative flex w-[62%] flex-col items-start gap-3 py-5 pl-5 md:w-[52%] md:gap-4 md:py-8 md:pl-10 xl:pl-14">
        <h1 className="font-display! text-balance text-[2.125rem] font-bold leading-[1.1] md:text-[2.75rem] xl:text-6xl">
          Fresh Meat Delivered to Your Home
        </h1>
        <p className="max-w-40 text-[15px] md:max-w-64 xl:max-w-none md:text-lg">Cut to order at your Jovanne’s branch.</p>
        <Link
          href="/categories"
          className="inline-flex min-h-12 items-center rounded-xl bg-card px-5 text-base font-bold text-primary-hover hover:bg-primary-soft md:px-7"
        >
          Order now
        </Link>
      </div>
    </section>
  );
}
