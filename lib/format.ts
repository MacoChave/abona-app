const dateTimeFormatter: Intl.DateTimeFormat = new Intl.DateTimeFormat("es-GT", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Guatemala",
});

export function formatDateTime(date: Date): string {
  return dateTimeFormatter.format(date);
}
