export const instagram = process.env.NEXT_PUBLIC_INSTAGRAM_URL || "https://www.instagram.com/";
export const tiktok = process.env.NEXT_PUBLIC_TIKTOK_URL || "https://www.tiktok.com/@kumo11_";
const whatsapp = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "593997612001").replace(/\D/g, "");

export function orderLink(message: string) {
  return `https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`;
}
