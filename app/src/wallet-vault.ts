const storageKey = "travelseal.diana.wallet.v1"
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
function bytes(value: string) {
  if (!/^(?:[a-f0-9]{2})+$/.test(value)) throw new Error("Invalid vault data.")
  return Uint8Array.from(value.match(/../g)!, part => Number.parseInt(part, 16))
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  )
}

export const hasVault = () => localStorage.getItem(storageKey) !== null

export async function saveVault(mnemonic: string, password: string) {
  if (password.length < 12) throw new Error("Use a password with at least 12 characters.")
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt)
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(mnemonic))
  localStorage.setItem(storageKey, JSON.stringify({ salt: hex(salt), iv: hex(iv), ciphertext: hex(new Uint8Array(encrypted)) }))
}

export async function unlockVault(password: string) {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) throw new Error("Missing vault")
    const { salt, iv, ciphertext } = JSON.parse(raw)
    const key = await deriveKey(password, bytes(salt))
    return decoder.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv) }, key, bytes(ciphertext)))
  } catch {
    throw new Error("Could not unlock this wallet. Check your password.")
  }
}
