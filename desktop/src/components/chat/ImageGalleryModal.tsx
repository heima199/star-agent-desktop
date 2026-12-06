import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Download, ExternalLink, X } from 'lucide-react'
import { IconButton } from '@/components/ui/IconButton'
import { Modal } from '@/components/ui/Modal'
import { ErrorState } from '@/components/ui/ErrorState'
import { ZoomableImage, type ZoomableImageProps } from '@/components/ui/ZoomableImage'
import { floatingPillClass } from '@/components/ui/ZoomControls'
import { useAuthedImageFallback } from '../../lib/useAuthedImageFallback'
import { getDesktopHost } from '@/lib/desktopHost'
import { isRootedLocalPath } from '@/lib/handlePreviewLink'
import { openLocalFileWithSystem, reportOpenFailure } from '@/lib/systemFileOpen'
import { useTranslation } from '../../i18n'
import { downloadGalleryImage } from '@/components/chat/downloadGalleryImage'
import { useUIStore } from '@/stores/uiStore'
import { toolResultImageToBlob } from '@/lib/toolResultContent'
import { ConversationImageGalleryContext, sameGalleryImage, type GalleryImage } from '@/components/chat/conversationImageGallery'

type Props = {
  open: boolean
  images: GalleryImage[]
  activeIndex: number
  onClose: () => void
  onSelect: (index: number) => void
}

function useGalleryImageSource(image: GalleryImage) {
  const [decoded, setDecoded] = useState<{ image: GalleryImage; url: string | null } | null>(null)
  useEffect(() => {
    if (image.src || !image.inline) return
    try {
      const url = URL.createObjectURL(toolResultImageToBlob(image.inline))
      setDecoded({ image, url })
      return () => URL.revokeObjectURL(url)
    } catch {
      setDecoded({ image, url: null })
    }
  }, [image])
  return {
    src: image.src || (decoded?.image === image ? decoded.url ?? undefined : undefined),
    failed: decoded?.image === image && decoded.url === null,
  }
}

/** The lightbox picture, which also loads where a bare request is refused (web UI, H5). */
function AuthedZoomableImage({ image, onError, actions, ...props }: Omit<ZoomableImageProps, 'src'> & { image: GalleryImage }) {
  const t = useTranslation()
  const { src, failed: decodeFailed } = useGalleryImageSource(image)
  const [failed, setFailed] = useState(false)
  const authed = useAuthedImageFallback(src, () => {
    setFailed(true)
    onError?.()
  })
  if (src && !decodeFailed && !failed) {
    return <ZoomableImage {...props} actions={actions} src={authed.src ?? src} onError={authed.onError} />
  }
  // Without a picture there is no zoom cluster, but the reader still needs the
  // toolbar to move on or leave.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 items-center justify-center">
        {decodeFailed || failed ? <ErrorState title={t('chat.imageLoadFailed')} detail={image.name} /> : null}
      </div>
      <GalleryToolbarRow>{actions}</GalleryToolbarRow>
    </div>
  )
}

function GalleryToolbarRow({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none flex shrink-0 items-center justify-center gap-2 py-4">
      <div className="pointer-events-auto flex items-center gap-2">
        <div className={floatingPillClass('lightbox')}>{children}</div>
      </div>
    </div>
  )
}

export function ImageGalleryModal(props: Props) {
  const getConversationImages = useContext(ConversationImageGalleryContext)
  return getConversationImages && props.open
    ? <ConversationGalleryModal {...props} getImages={getConversationImages} />
    : <GalleryModal {...props} />
}

function mergeGalleryImages(history: GalleryImage[], local: GalleryImage[]): GalleryImage[] {
  const all = [...history]
  for (const image of local) {
    const index = all.findIndex((candidate) => sameGalleryImage(candidate, image))
    // A tool strip's blob belongs to that row; the viewer owns its decoded copy.
    const owned = image.inline ? { ...image, src: '' } : image
    if (index < 0) all.push(owned)
    else all[index] = owned
  }
  return all
}

function ConversationGalleryModal({ getImages, ...props }: Props & { getImages: () => GalleryImage[] | Promise<GalleryImage[]> }) {
  // Capture once per opening, including asynchronous disk-confirmed names. Show
  // the clicked picture immediately and keep the selection if navigation occurs
  // before the rest of the history resolves.
  const [opening] = useState(() => ({ result: getImages(), local: props.images }))
  const [selection, setSelection] = useState(() => {
    const images = mergeGalleryImages(Array.isArray(opening.result) ? opening.result : [], opening.local)
    const clicked = props.images[props.activeIndex]
    return { images, activeIndex: clicked ? images.findIndex((image) => sameGalleryImage(image, clicked)) : -1 }
  })
  useEffect(() => {
    if (Array.isArray(opening.result)) return
    let current = true
    void opening.result.then((history) => {
      if (!current) return
      setSelection((previous) => {
        const images = mergeGalleryImages(history, opening.local)
        const active = previous.images[previous.activeIndex]
        return { images, activeIndex: active ? images.findIndex((image) => sameGalleryImage(image, active)) : -1 }
      })
    }).catch(() => { /* The clicked message remains usable if history cannot resolve. */ })
    return () => { current = false }
  }, [opening])
  return <GalleryModal {...props} {...selection} onSelect={(activeIndex) => setSelection((previous) => ({ ...previous, activeIndex }))} />
}

function GalleryModal({ open, images, activeIndex, onClose, onSelect }: Props) {
  const t = useTranslation()
  const activeImage = images[activeIndex]
  const [downloading, setDownloading] = useState(false)
  const pointerStart = useRef<{ x: number; y: number; interactive: boolean } | null>(null)
  const [stage, setStage] = useState<HTMLDivElement | null>(null)
  useWheelZoom(stage)

  useEffect(() => {
    if (!open || images.length <= 1) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        onSelect((activeIndex - 1 + images.length) % images.length)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        onSelect((activeIndex + 1) % images.length)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [activeIndex, images.length, onSelect, open])

  if (!activeImage) return null

  // Only in the desktop app: in a browser the "system" is the machine the server
  // runs on, which is not the one the reader is looking at. (Same rule as the
  // attachment chips.)
  const host = getDesktopHost()
  const originalPath = activeImage.path && isRootedLocalPath(activeImage.path) && host.isDesktop && host.capabilities.shell
    ? activeImage.path
    : undefined

  const download = async () => {
    if (downloading) return
    setDownloading(true)
    try {
      await downloadGalleryImage(activeImage)
    } catch {
      useUIStore.getState().addToast({ type: 'error', message: t('attachments.downloadFailed') })
    } finally {
      setDownloading(false)
    }
  }

  const step = (delta: number) => onSelect((activeIndex + delta + images.length) % images.length)
  const toolbarButton = { size: '2xl', shape: 'circle', surface: 'lightbox' } as const
  const actions = (
    <div data-gallery-toolbar="" className="contents">
      {images.length > 1 ? (
        <IconButton
          {...toolbarButton}
          icon={<ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />}
          label={t('attachments.previousImage')}
          onClick={() => step(-1)}
        />
      ) : null}
      <span className="min-w-[4rem] px-2 text-center font-mono text-xs tabular-nums">
        {activeIndex + 1} / {images.length}
      </span>
      {images.length > 1 ? (
        <IconButton
          {...toolbarButton}
          icon={<ArrowRight size={20} strokeWidth={1.75} aria-hidden="true" />}
          label={t('attachments.nextImage')}
          onClick={() => step(1)}
        />
      ) : null}
      {originalPath ? (
        <IconButton
          {...toolbarButton}
          icon={<ExternalLink size={20} strokeWidth={1.75} />}
          label={t('workspace.openInSystemApp')}
          onClick={() => {
            void openLocalFileWithSystem(originalPath).catch(() => reportOpenFailure(originalPath))
          }}
        />
      ) : null}
      <IconButton
        {...toolbarButton}
        icon={<Download size={20} strokeWidth={1.75} />}
        label={t('attachments.downloadImage')}
        loading={downloading}
        onClick={() => { void download() }}
      />
      <IconButton
        {...toolbarButton}
        icon={<X size={20} strokeWidth={1.75} />}
        label={t('workbench.close')}
        onClick={onClose}
      />
    </div>
  )

  return (
    <Modal open={open} onClose={onClose} title={activeImage.name} variant="lightbox">
      <div
        className="relative flex h-full min-h-0 flex-col"
        onPointerDownCapture={(event) => {
          pointerStart.current = {
            x: event.clientX,
            y: event.clientY,
            interactive: event.target instanceof Element && !!event.target.closest(INTERACTIVE),
          }
        }}
        onClick={(event) => {
          const start = pointerStart.current
          pointerStart.current = null
          // The full-screen content covers Modal's backdrop. Its empty stage
          // still dismisses, but image clicks, the toolbar and captured pan
          // gestures do not.
          if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return
          if (start?.interactive || (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4)) return
          onClose()
        }}
      >
        <div ref={setStage} className="flex min-h-0 flex-1 flex-col px-4 pt-6 sm:px-6">
          <AuthedZoomableImage
            key={`${activeIndex}:${activeImage.src}`}
            image={activeImage}
            alt={activeImage.name}
            surface="lightbox"
            actions={actions}
            labels={{
              group: t('workspace.zoom.group'),
              zoomIn: t('workspace.zoom.in'),
              zoomOut: t('workspace.zoom.out'),
              fit: t('workspace.zoom.fitWindow'),
            }}
          />
        </div>
      </div>
    </Modal>
  )
}

/** Clicks on these never dismiss the viewer: the picture, its controls, an error. */
const INTERACTIVE = 'img, button, a, [role="alert"], [data-gallery-toolbar]'

/**
 * A plain wheel over the picture zooms it here, where there is no page to scroll.
 * ZoomableImage already zooms on Ctrl/⌘+wheel — anchored under the pointer, within
 * its limits — so the plain wheel is handed to it as that gesture.
 */
function useWheelZoom(stage: HTMLElement | null) {
  useEffect(() => {
    if (!stage) return
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.deltaY === 0) return
      const surface = stage.querySelector('[data-workspace-scroll-surface]')
      if (!surface || !(event.target instanceof Node) || !surface.contains(event.target)) return
      event.preventDefault()
      event.stopPropagation()
      // Line- and page-mode wheels report tiny deltas; the step is clamped anyway.
      const deltaY = event.deltaMode === 0 ? event.deltaY : event.deltaY * 40
      surface.dispatchEvent(new WheelEvent('wheel', {
        deltaY,
        clientX: event.clientX,
        clientY: event.clientY,
        ctrlKey: true,
        bubbles: false,
        cancelable: true,
      }))
    }
    // Capture and non-passive: it must run before the scroll area's own listener
    // and be able to stop the page from scrolling.
    stage.addEventListener('wheel', onWheel, { capture: true, passive: false })
    return () => stage.removeEventListener('wheel', onWheel, { capture: true })
  }, [stage])
}
