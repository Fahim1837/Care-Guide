import React, { useEffect, useRef } from 'react'

export default function ConfirmDialog({ title, children, onCancel, onConfirm }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    element.showModal()
    return () => {
      element.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [])
  return <dialog ref={dialog} className="confirm-dialog" aria-labelledby="confirm-heading"
    onCancel={event => { event.preventDefault(); onCancel() }}>
    <h2 id="confirm-heading">{title}</h2>
    <p>{children}</p>
    <div className="edit-actions">
      <button type="button" className="secondary" autoFocus onClick={onCancel}>Cancel</button>
      <button type="button" className="danger" onClick={onConfirm}>Delete</button>
    </div>
  </dialog>
}
