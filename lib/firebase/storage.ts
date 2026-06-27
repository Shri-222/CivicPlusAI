'use client'

import { ref, uploadBytes, getDownloadURL, getStorage } from 'firebase/storage'
import app from './client'

// Optional future service only. The free MVP stores compressed image data URLs
// in Firestore and does not call Firebase Storage.
const storage = app ? getStorage(app) : null
const disabledMessage =
  'Firebase Storage is intentionally not used in the free MVP. Use compressed image data URLs instead.'

export async function uploadIssueImage(file: File, issueId: string): Promise<string> {
  try {
    if (!storage) {
      throw new Error(disabledMessage)
    }

    const fileName = `${Date.now()}_${file.name}`
    const storageRef = ref(storage, `issues/${issueId}/${fileName}`)
    const snapshot = await uploadBytes(storageRef, file)
    const downloadUrl = await getDownloadURL(snapshot.ref)
    return downloadUrl
  } catch (error) {
    console.error('[v0] Error uploading issue image:', error)
    throw error
  }
}

export async function uploadResolutionImage(
  file: File,
  issueId: string
): Promise<string> {
  try {
    if (!storage) {
      throw new Error(disabledMessage)
    }

    const fileName = `${Date.now()}_${file.name}`
    const storageRef = ref(storage, `resolutions/${issueId}/${fileName}`)
    const snapshot = await uploadBytes(storageRef, file)
    const downloadUrl = await getDownloadURL(snapshot.ref)
    return downloadUrl
  } catch (error) {
    console.error('[v0] Error uploading resolution image:', error)
    throw error
  }
}

export async function getImageUrl(path: string): Promise<string> {
  try {
    if (!storage) {
      throw new Error(disabledMessage)
    }

    const storageRef = ref(storage, path)
    return await getDownloadURL(storageRef)
  } catch (error) {
    console.error('[v0] Error getting image URL:', error)
    throw error
  }
}
