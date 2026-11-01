import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AsyncState } from '../../components/feedback/AsyncState'
import { SelectControl } from '../../components/forms/SelectControl'
import { AuthExpiredError } from '../auth/auth.service'
import { SettingsSubpage } from '../settings/components/SettingsSubpage'
import { fetchProfile, makeProfilePatch, ProfileSaveUnconfirmedError, updateProfile, type Profile } from './profile.api'
import './profile.css'

export function ProfilePage() {
  const [attempt, setAttempt] = useState(0)
  return <ProfileContent key={attempt} onReload={() => setAttempt(value => value + 1)} />
}

function ProfileContent({ onReload }: { onReload: () => void }) {
  const navigate = useNavigate()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loadError, setLoadError] = useState('')
  const [name, setName] = useState('')
  const [region, setRegion] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  const [unconfirmed, setUnconfirmed] = useState(false)
  const saveRef = useRef<AbortController | null>(null)

  function returnToLogin() {
    navigate('/login', { replace: true, state: { from: '/profile' } })
  }

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const data = await fetchProfile(controller.signal)
        if (controller.signal.aborted) return
        setProfile(data)
        setName(data.displayName ?? '')
        setRegion(data.preferredRegion ?? '')
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof AuthExpiredError) {
          navigate('/login', { replace: true, state: { from: '/profile' } })
          return
        }
        setLoadError(error instanceof Error ? error.message : 'Không tải được hồ sơ. Vui lòng thử lại.')
      }
    }
    void load()
    return () => { controller.abort(); saveRef.current?.abort() }
  }, [navigate])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profile || saveRef.current || unconfirmed) return
    setMessage('')
    setSaveError('')
    let patch
    try { patch = makeProfilePatch(profile, name, region) }
    catch { setSaveError('Tên hiển thị tối đa 120 ký tự. Vui lòng kiểm tra lại.'); return }
    if (!Object.keys(patch).length) { setMessage('Hồ sơ chưa có thay đổi.'); return }
    const controller = new AbortController()
    saveRef.current = controller
    setSaving(true)
    try {
      const data = await updateProfile(patch, controller.signal)
      if (controller.signal.aborted) return
      setProfile(data)
      setName(data.displayName ?? '')
      setRegion(data.preferredRegion ?? '')
      setMessage('Đã lưu hồ sơ.')
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof AuthExpiredError) { returnToLogin(); return }
      setUnconfirmed(error instanceof ProfileSaveUnconfirmedError)
      setSaveError(error instanceof Error ? error.message : 'Chưa lưu được hồ sơ. Vui lòng thử lại.')
    } finally {
      if (!controller.signal.aborted) setSaving(false)
      if (saveRef.current === controller) saveRef.current = null
    }
  }

  const regionOptions = [
    { value: '', label: 'Chưa chọn' },
    { value: 'north', label: 'Miền Bắc' },
    { value: 'south', label: 'Miền Nam' },
    ...(profile?.preferredRegion && !['north', 'south'].includes(profile.preferredRegion)
      ? [{ value: profile.preferredRegion, label: 'Vùng hiện tại' }] : []),
  ]

  return (
    <SettingsSubpage title="Sửa hồ sơ">
      {loadError ? <AsyncState kind="error" title="Không tải được hồ sơ" description={loadError} action={{ label: 'Thử lại', onClick: onReload }} /> : !profile ? <AsyncState kind="loading" title="Đang tải hồ sơ…" /> : (
        <form className="profile-form" onSubmit={event => { void save(event) }} noValidate aria-busy={saving}>
          <div className="profile-email"><span>Email</span><strong>{profile.email}</strong><small>{profile.emailVerified ? 'Email đã xác thực' : 'Email chưa xác thực'}</small></div>
          <label htmlFor="profile-name">Tên hiển thị</label>
          <input id="profile-name" name="displayName" value={name} autoComplete="name" readOnly={saving || unconfirmed}
            aria-describedby="profile-name-hint" onChange={event => { setName(event.target.value); setSaveError(''); setMessage('') }} />
          <small id="profile-name-hint">Tối đa 120 ký tự. Để trống để dùng email.</small>
          <label htmlFor="profile-region">Vùng ký hiệu ưu tiên</label>
          <SelectControl id="profile-region" label="Vùng ký hiệu ưu tiên" value={region} options={regionOptions} fullWidth disabled={saving || unconfirmed}
            onChange={value => { setRegion(value); setSaveError(''); setMessage('') }} />
          {saveError && <p className="profile-error" role="alert">{saveError}</p>}
          {unconfirmed ? <button type="button" className="profile-save" onClick={onReload}>Tải lại hồ sơ để kiểm tra</button> : <button type="submit" className="profile-save" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu thay đổi'}</button>}
          {message && <p role="status" className="profile-success">{message}</p>}
        </form>
      )}
    </SettingsSubpage>
  )
}
