// Tìm mã phòng cho các máy ở cùng một chỗ. Máy chung Wi-Fi ra Internet bằng cùng một địa chỉ, nên băm địa chỉ đó
// thành mã: mỗi máy tự tính ra cùng mã mà không cần quét hay hỏi ai. Web không được phép tự phát Bluetooth.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // bỏ I, O, 0, 1 cho khỏi đọc nhầm
export const CODE_LENGTH = 6;
const STUN = "stun:stun.l.google.com:19302";

const toCode = (bytes: Uint8Array) => Array.from(bytes.slice(0, CODE_LENGTH), (b) => LETTERS[b % LETTERS.length]).join("");
export const randomCode = () => toCode(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)));
export const cleanCode = (text: string) => [...text.toUpperCase()].filter((c) => LETTERS.includes(c)).join("").slice(0, CODE_LENGTH);

export async function codeFor(address: string): Promise<string> {
  return toCode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`handspeak-phong-1|${address}`))));
}

// Địa chỉ IPv4 bên ngoài của mạng đang dùng, hỏi qua STUN; null nếu không biết (mất mạng, mạng chỉ có IPv6).
export async function publicAddress(timeoutMs = 4_000): Promise<string | null> {
  const pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] });
  try {
    return await new Promise<string | null>((resolve) => {
      setTimeout(() => resolve(null), timeoutMs);
      pc.onicecandidate = ({ candidate }) => {
        if (!candidate) return resolve(null);
        const parts = candidate.candidate.split(" ");
        if (parts[7] === "srflx" && /^\d+(\.\d+){3}$/.test(parts[4])) resolve(parts[4]);
      };
      pc.createDataChannel("x");
      pc.createOffer().then((offer) => pc.setLocalDescription(offer), () => resolve(null));
    });
  } finally {
    pc.close();
  }
}
