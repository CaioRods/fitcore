/**
 * QR de verdade — não um desenho de QR.
 *
 * O payload é o mesmo que `joinByCode` do app do aluno aceita
 * (`fitcore://join?gym=…&code=…`). Se os dois lados divergirem, o balcão
 * imprime um quadrado bonito que nenhum celular abre.
 *
 * Fundo branco sempre, mesmo no tema escuro: QR claro sobre fundo escuro
 * inverte o contraste e falha em boa parte dos leitores de celular. É a
 * exceção à paleta, e é uma exceção deliberada.
 */
import { useRef } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import { Download, Printer } from 'lucide-react'
import { Button } from './ui'

export function Qr({ value, size = 188 }: { value: string; size?: number }) {
  return (
    <div className="rounded-2xl bg-white p-4">
      <QRCodeCanvas value={value} size={size} bgColor="#ffffff" fgColor="#000000" level="M" />
    </div>
  )
}

/**
 * QR com as duas saídas que o balcão realmente usa: salvar para mandar no
 * WhatsApp, e imprimir para colar ou entregar no papel.
 */
export function QrWithActions({
  value,
  filename,
  caption,
  size = 188,
}: {
  value: string
  filename: string
  caption?: string
  size?: number
}) {
  const boxRef = useRef<HTMLDivElement>(null)

  function canvas(): HTMLCanvasElement | null {
    return boxRef.current?.querySelector('canvas') ?? null
  }

  function download() {
    const url = canvas()?.toDataURL('image/png')
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = `${filename}.png`
    a.click()
  }

  function print() {
    const url = canvas()?.toDataURL('image/png')
    if (!url) return
    // Janela própria em vez de `window.print()` na página inteira: imprimir o
    // painel sairia com barra lateral, tabela e tudo mais.
    const w = window.open('', '_blank', 'width=420,height=560')
    if (!w) return
    w.document.write(`
      <html><head><title>${filename}</title>
      <style>
        body { font-family: ui-sans-serif, system-ui, sans-serif; text-align: center;
               padding: 40px 24px; color: #000; }
        img { width: 260px; height: 260px; }
        p { font-size: 13px; color: #444; margin-top: 16px; line-height: 1.5; }
        strong { display: block; font-size: 22px; letter-spacing: 4px; margin-top: 12px; }
      </style></head>
      <body onload="window.print(); setTimeout(() => window.close(), 300)">
        <img src="${url}" alt="QR" />
        ${caption ? `<strong>${caption}</strong>` : ''}
        <p>Abra o FitCore, toque em "Tenho um código ou QR" e aponte para este código.</p>
      </body></html>
    `)
    w.document.close()
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div ref={boxRef} className="rounded-2xl bg-white p-4">
        <QRCodeCanvas value={value} size={size} bgColor="#ffffff" fgColor="#000000" level="M" />
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={download}>
          <Download size={14} />
          Salvar PNG
        </Button>
        <Button size="sm" onClick={print}>
          <Printer size={14} />
          Imprimir
        </Button>
      </div>
    </div>
  )
}
