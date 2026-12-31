import { useEffect, useRef, useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'

/** Built into Chrome on Android and on a Mac; other browsers use a scanner or type the code. */
interface Detector {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>
}
const Detector = (globalThis as { BarcodeDetector?: new () => Detector }).BarcodeDetector
export const canScan = !!Detector && !!globalThis.navigator?.mediaDevices?.getUserMedia

/** The camera, until it reads a barcode. Nothing it sees is kept or sent. */
export function CameraScanDialog({ onClose, onCode }: { onClose: () => void; onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const found = useRef(onCode)
  useEffect(() => {
    found.current = onCode
  }, [onCode])

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer = 0
    let done = false
    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        const el = video.current
        if (done || !el || !Detector) return stop()
        el.srcObject = stream
        await el.play()
        const detector = new Detector()
        const look = async () => {
          const [hit] = await detector.detect(el).catch(() => [])
          if (done) return
          if (hit?.rawValue) return found.current(hit.rawValue)
          timer = window.setTimeout(() => void look(), 150)
        }
        void look()
      } catch {
        if (!done) setError('The camera could not be opened. Allow it for this site in the browser, or type the code.')
      }
    }
    const stop = () => stream?.getTracks().forEach((t) => t.stop())
    void start()
    return () => {
      done = true
      clearTimeout(timer)
      stop()
    }
  }, [])

  return (
    <Dialog open title="Scan a barcode" onClose={onClose}>
      <div className="flex flex-col gap-4">
        {error ? <Alert>{error}</Alert> : <video ref={video} muted playsInline aria-label="Camera" className="aspect-[4/3] w-full rounded-2xl bg-subtle object-cover" />}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
      </div>
    </Dialog>
  )
}
