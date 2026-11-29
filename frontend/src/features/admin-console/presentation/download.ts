/** Hands a text file to the browser as a download (a Blob behind a temporary object URL). */
export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the click has been handled: some browsers cancel the download if it is revoked at once.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
