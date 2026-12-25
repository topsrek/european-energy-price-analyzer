const linkClass = 'underline underline-offset-2 hover:text-foreground';

/** Credit for the price data below a chart; its licence (CC BY 4.0) requires one. */
const PriceSource = () => (
  <p className="px-2 pt-2 text-xs text-muted-foreground">
    Daten:{' '}
    <a href="https://www.smard.de/" target="_blank" rel="noopener noreferrer" className={linkClass}>
      Bundesnetzagentur | SMARD.de
    </a>
    {' '}(
    <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noopener noreferrer" className={linkClass}>
      CC BY 4.0
    </a>
    )
  </p>
);

export default PriceSource;
