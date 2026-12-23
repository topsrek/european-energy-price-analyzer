/** Shown in place of a chart that crashed while drawing; the controls around it keep working. */
const ChartError = () => (
  <div className="flex h-[400px] items-center justify-center rounded-lg bg-muted px-4 text-center">
    <p role="alert" className="text-muted-foreground">
      Das Diagramm konnte nicht gezeichnet werden. Bitte Zeitraum oder Filter ändern oder die Seite neu laden.
    </p>
  </div>
);

export default ChartError;
