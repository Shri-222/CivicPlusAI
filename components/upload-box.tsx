'use client'

import { useRef, useState } from 'react'
import { Upload, Image as ImageIcon } from 'lucide-react'
import { GlassCard } from './glass-card'

interface UploadBoxProps {
  onImageUpload: (file: File) => void
  title?: string
  description?: string
}

export function UploadBox({
  onImageUpload,
  title = 'Upload Issue Image',
  description = 'Drag and drop or click to select',
}: UploadBoxProps) {
  const [isDragging, setIsDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = () => {
    setIsDragging(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const files = e.dataTransfer.files
    if (files.length > 0) {
      processFile(files[0])
    }
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.currentTarget.files
    if (files && files.length > 0) {
      processFile(files[0])
    }
  }

  const processFile = (file: File) => {
    if (file.type.startsWith('image/')) {
      onImageUpload(file)
    }
  }

  return (
    <GlassCard
      className={`cursor-pointer transition-all ${
        isDragging
          ? 'border-purple-500/50 bg-purple-500/10'
          : 'hover:border-purple-500/30'
      }`}
      onClick={() => inputRef.current?.click()}
    >
      <div className="flex flex-col items-center justify-center gap-4 p-12 text-center">
        <div className="rounded-full bg-gradient-to-br from-purple-500/20 to-blue-500/20 p-4">
          {isDragging ? (
            <Upload className="h-8 w-8 text-purple-400" />
          ) : (
            <ImageIcon className="h-8 w-8 text-blue-400" />
          )}
        </div>
        <div>
          <h3 className="text-lg font-semibold text-white">{title}</h3>
          <p className="text-sm text-slate-400">{description}</p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleInputChange}
        />
      </div>
    </GlassCard>
  )
}
