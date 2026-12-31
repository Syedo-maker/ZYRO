const WORDS = ['Lawn suits', 'Clay cups', 'Jhumkas', 'Phone covers', 'Ajrak shawls', 'Attar', 'Peshawari chappals', 'Truck art']

/**
 * What people sell, on one band across the page. It slides only as the visitor scrolls (.band-track in
 * index.css), so nothing moves by itself. Decoration: hidden from screen readers.
 */
export function Bands() {
  return (
    <div aria-hidden="true" className="relative z-10 -mt-10 select-none py-8 [overflow-x:clip] lg:-mt-16">
      <div className="-ml-[5vw] w-[110vw] -rotate-2 overflow-x-clip bg-accent py-3 text-on-accent sm:py-5">
        <p className="band-track flex w-max font-serif text-5xl italic leading-tight tracking-tight sm:text-7xl">
          {[0, 1].map((copy) =>
            WORDS.map((w) => (
              <span key={`${w}${copy}`} className="whitespace-nowrap pr-10 sm:pr-16">
                {w}
              </span>
            )),
          )}
        </p>
      </div>
    </div>
  )
}
