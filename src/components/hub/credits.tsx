import { SITE } from "@/lib/site";

/** The people behind a film come at its end, on black. Here too. */
export function Credits() {
  const { author, sister, repository } = SITE;
  const link = "underline decoration-white/30 underline-offset-[5px] transition-colors hover:decoration-white";
  const row = "grid gap-0.5 sm:grid-cols-2 sm:gap-8 sm:text-left";
  const job = "text-white/55 sm:text-right";
  return (
    <section id="about" aria-labelledby="about-title" className="mt-14 scroll-mt-24 rounded-2xl bg-black px-6 py-16 text-center text-white shadow-[0_0_0_1px_rgb(255_255_255/0.1)] md:mt-20 md:py-24">
      <p className="text-white/55">Designed and built by</p>
      <h2 id="about-title" className="mx-auto mt-3 max-w-[16ch] text-[34px] leading-[1.02] font-extrabold tracking-[-0.045em] text-balance sm:text-[52px]">{author.name}</h2>
      <dl className="mx-auto mt-12 max-w-[640px] space-y-6 text-[15px] sm:space-y-4">
        <div className={row}><dt className={job}>Portfolio</dt><dd><a className={link} href={author.url} target="_blank" rel="me noopener noreferrer">andi-bachdar-dd.vercel.app</a></dd></div>
        <div className={row}><dt className={job}>Get in touch</dt><dd><a className={link} href={author.linkedin} target="_blank" rel="me noopener noreferrer">LinkedIn</a></dd></div>
        <div className={row}><dt className={job}>Source code</dt><dd><a className={link} href={repository} target="_blank" rel="noopener noreferrer">GitHub</a></dd></div>
        <div className={row}><dt className={job}>From the same studio</dt><dd><a className={link} href={sister.url} target="_blank" rel="noopener noreferrer">{sister.name}</a>, for documents</dd></div>
      </dl>
      <p className="mt-14 text-sm text-white/55">No file was uploaded in the making of your video.</p>
    </section>
  );
}
