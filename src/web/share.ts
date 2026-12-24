/** Opens WhatsApp with the message written. The person chooses the chat and presses send. */
export function shareUrl(total: number): string {
  return `https://wa.me/?text=${encodeURIComponent(`Our total: ${total.toLocaleString('en-GB')} salawat`)}`;
}
