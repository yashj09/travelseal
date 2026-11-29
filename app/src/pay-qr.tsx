import { useEffect, useState } from "react"
import { toDataURL } from "qrcode"
import jsQR from "jsqr"

export function ReceiveQr({ address }: { address: string }) {
  const [url, setUrl] = useState("")
  useEffect(() => {
    let active = true
    toDataURL(address, { width: 216, margin: 2 }).then(value => {
      if (active) setUrl(value)
    }).catch(() => { if (active) setUrl("") })
    return () => { active = false }
  }, [address])
  return url && <img src={url} width={216} height={216} alt="QR code for your Diana receive address" />
}

export function ScanQr({ onAddress, validate }: { onAddress: (address: string) => void; validate: (address: string) => boolean }) {
  const [error, setError] = useState("")
  return <div className="my-3">
    <label>Scan recipient QR<input type="file" accept="image/*" capture="environment" onChange={async event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ""
      if (!file) return
      setError("")
      try {
        const bitmap = await createImageBitmap(file)
        const canvas = document.createElement("canvas")
        const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
        canvas.width = Math.max(1, Math.round(bitmap.width * scale))
        canvas.height = Math.max(1, Math.round(bitmap.height * scale))
        const context = canvas.getContext("2d")
        context?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        bitmap.close()
        const pixels = context?.getImageData(0, 0, canvas.width, canvas.height)
        const address = pixels && jsQR(pixels.data, pixels.width, pixels.height)?.data.trim()
        if (!address || !validate(address)) throw new Error("Use a QR code containing a Diana receive address.")
        onAddress(address)
      } catch (error) {
        setError(error instanceof Error ? error.message : "Could not read this QR image.")
      }
    }} /></label>
    {error && <p role="alert" className="ts-error">{error}</p>}
  </div>
}
