/** Opens WhatsApp with the message written. The person chooses the chat and presses send. */
export function shareUrl(total: number): string {
  return whatsapp(`Our total: ${total.toLocaleString('en-GB')} salawat`);
}

export function inviteUrl(group: string, origin: string, code: string): string {
  return whatsapp(`Join ${group} on Global Salawat: ${origin}/?join=${code}`);
}

function whatsapp(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
