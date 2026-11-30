import React, { useEffect, useRef, useState } from 'react';
import { ASSETS, IconBadge, ModalPortal, SmartImage, TTIcon, triggerHaptic } from './AppIcons';
import { uploadCompressedMedia } from '../utils/cloudService';

const EVENT_SEEN_PREFIX = 'tt_event_popup_seen_v1_';

function getPeruTodayIso() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
}

export function createDefaultEventAnnouncement() {
  return {
    id: `ev-${Date.now()}`,
    active: false,
    badge: '🏆 NUEVO CAMPEONATO',
    title: '',
    subtitle: '',
    description: '',
    imageUrl: ASSETS.torneoApertura,
    ctaLabel: 'Ir al Torneo',
    actionType: 'tournament', // 'tournament' | 'master' | 'retos' | 'sedes' | 'shop' | 'url'
    tournamentId: '',
    targetUrl: '',
    frequency: 'daily', // 'always' | 'daily' | 'once'
    expiresAt: '',
    updatedAt: null,
  };
}

export function normalizeEventAnnouncement(raw) {
  const base = createDefaultEventAnnouncement();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    id: String(raw.id || base.id),
    active: Boolean(raw.active),
    badge: String(raw.badge || base.badge).trim(),
    title: String(raw.title || '').trim(),
    subtitle: String(raw.subtitle || '').trim(),
    description: String(raw.description || '').trim(),
    imageUrl: String(raw.imageUrl || ASSETS.torneoApertura).trim(),
    ctaLabel: String(raw.ctaLabel || 'Ir al Torneo').trim(),
    actionType: raw.actionType || 'tournament',
    tournamentId: String(raw.tournamentId || '').trim(),
    targetUrl: String(raw.targetUrl || '').trim(),
    frequency: ['always', 'daily', 'once'].includes(raw.frequency) ? raw.frequency : 'daily',
    expiresAt: String(raw.expiresAt || '').trim(),
  };
}

function isAnnouncementEligibleNow(ann) {
  if (!ann || !ann.active || !ann.title) return false;
  const todayPeru = getPeruTodayIso();
  if (ann.expiresAt && todayPeru > ann.expiresAt) return false;

  if (ann.frequency === 'always') return true;
  try {
    const seenVal = window.localStorage.getItem(`${EVENT_SEEN_PREFIX}${ann.id}`);
    if (!seenVal) return true;
    if (ann.frequency === 'once') return false;
    if (ann.frequency === 'daily') return seenVal !== todayPeru;
  } catch {
    return true;
  }
  return true;
}

function markAnnouncementSeen(ann) {
  if (!ann?.id) return;
  try {
    window.localStorage.setItem(`${EVENT_SEEN_PREFIX}${ann.id}`, getPeruTodayIso());
  } catch {
    // continuar
  }
}

/* ==========================================================================
   POP-UP GIGANTE DE EVENTO / CAMPEONATO (ESTILO CLASH ROYALE)
   - Visible para TODOS (incluidos VIP · independiente de anuncios comerciales)
   - Botón grande de teletransporte directo al torneo/sección + cierre limpio
   ========================================================================== */
export function EventAnnouncementModal({
  announcement = null,
  previewAnnouncement = null,
  isSuppressed = false,
  onClosePreview,
  onNavigateAction,
  onVisibilityChange,
}) {
  const [visibleData, setVisibleData] = useState(null);
  const shownThisMountRef = useRef('');

  useEffect(() => {
    if (previewAnnouncement) {
      setVisibleData(normalizeEventAnnouncement({ ...previewAnnouncement, active: true }));
      return;
    }
    const norm = normalizeEventAnnouncement(announcement);
    if (isSuppressed || !norm.active || !norm.title) return;
    if (shownThisMountRef.current === norm.id) return;
    if (!isAnnouncementEligibleNow(norm)) return;

    const timer = window.setTimeout(() => {
      shownThisMountRef.current = norm.id;
      setVisibleData(norm);
    }, 380);
    return () => window.clearTimeout(timer);
  }, [announcement, previewAnnouncement, isSuppressed]);

  useEffect(() => {
    if (onVisibilityChange) onVisibilityChange(Boolean(visibleData));
  }, [visibleData, onVisibilityChange]);

  if (!visibleData) return null;

  const isPreview = Boolean(previewAnnouncement);

  const handleClose = () => {
    triggerHaptic('light');
    if (!isPreview) markAnnouncementSeen(visibleData);
    setVisibleData(null);
    if (isPreview && onClosePreview) onClosePreview();
  };

  const handlePrimaryGo = () => {
    triggerHaptic('success');
    if (!isPreview) markAnnouncementSeen(visibleData);
    const payload = { ...visibleData };
    setVisibleData(null);
    if (isPreview && onClosePreview) onClosePreview();
    if (onNavigateAction) onNavigateAction(payload);
  };

  return (
    <div
      className="tt-evpop-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Evento destacado: ${visibleData.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="tt-evpop-card">
        <div className="tt-evpop-top">
          <span className="tt-evpop-badge">
            <i aria-hidden="true" />
            {isPreview ? `VISTA PREVIA · ${visibleData.badge}` : visibleData.badge}
          </span>
          <button
            type="button"
            className="tt-evpop-x"
            aria-label="Cerrar anuncio de evento"
            onClick={handleClose}
          >
            ✕
          </button>
        </div>

        <div className="tt-evpop-media">
          <SmartImage
            src={visibleData.imageUrl || ASSETS.torneoApertura}
            fallbackSrc={ASSETS.torneoApertura}
            alt={visibleData.title}
            priority
            className="tt-evpop-img"
          />
          <div className="tt-evpop-scrim" />
          <div className="tt-evpop-logo-float">
            <SmartImage
              src={ASSETS.logo}
              alt="TOTAL TENIS"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>
        </div>

        <div className="tt-evpop-body">
          {visibleData.subtitle && (
            <span className="tt-evpop-sub">{visibleData.subtitle}</span>
          )}
          <h2 className="tt-evpop-title">{visibleData.title}</h2>
          {visibleData.description && (
            <p className="tt-evpop-desc">{visibleData.description}</p>
          )}

          <div className="tt-evpop-actions">
            <button
              type="button"
              className="tt-evpop-cta"
              onClick={handlePrimaryGo}
            >
              <span>{visibleData.ctaLabel || 'Ir al Evento'}</span>
              <span>›</span>
            </button>

            <button
              type="button"
              className="tt-evpop-close-btn"
              onClick={handleClose}
            >
              Cerrar y continuar
            </button>
          </div>
        </div>
      </div>

      <style>{`
        .tt-evpop-backdrop {
          position: fixed;
          inset: 0;
          z-index: 1750;
          background: rgba(8, 1, 18, 0.88);
          backdrop-filter: blur(18px) saturate(150%);
          -webkit-backdrop-filter: blur(18px) saturate(150%);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: calc(env(safe-area-inset-top, 0px) + 14px) 14px calc(env(safe-area-inset-bottom, 0px) + 14px);
          animation: ttEvFade 220ms ease both;
        }
        @keyframes ttEvFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .tt-evpop-card {
          position: relative;
          width: 100%;
          max-width: 440px;
          max-height: 92dvh;
          overflow-y: auto;
          border-radius: 28px;
          background: linear-gradient(180deg, #2A0B4D 0%, #140325 100%);
          border: 2px solid rgba(0, 220, 125, 0.72);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.34),
            0 8px 0 #0B0116,
            0 28px 66px rgba(0, 0, 0, 0.76);
          color: #FAF9F5;
          display: flex;
          flex-direction: column;
          animation: ttEvPop 320ms cubic-bezier(0.22, 1.26, 0.36, 1) both;
        }
        @keyframes ttEvPop {
          from { opacity: 0; transform: translateY(20px) scale(0.93); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .tt-evpop-top {
          position: absolute;
          top: 12px;
          left: 12px;
          right: 12px;
          z-index: 5;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .tt-evpop-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          border-radius: 12px;
          background: rgba(13, 2, 25, 0.84);
          border: 1px solid rgba(0, 220, 125, 0.72);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          color: #7CF5C0;
          font-size: 0.65rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .tt-evpop-badge i {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #00DC7D;
          box-shadow: 0 0 10px #00DC7D;
          animation: ttLivePulse 1.6s infinite;
        }
        .tt-evpop-x {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.94);
          color: #160428;
          font-size: 0.92rem;
          font-weight: 900;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 3px 0 #BDB0D8, 0 6px 14px rgba(0, 0, 0, 0.4);
          cursor: pointer;
          transition: transform 110ms ease;
        }
        .tt-evpop-x:active {
          transform: translateY(2px) scale(0.94);
        }
        .tt-evpop-media {
          position: relative;
          aspect-ratio: 16 / 10;
          width: 100%;
          background: #140324;
          overflow: hidden;
        }
        .tt-evpop-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .tt-evpop-scrim {
          position: absolute;
          inset: 0;
          background: linear-gradient(
            180deg,
            rgba(16, 4, 30, 0.44) 0%,
            rgba(16, 4, 30, 0.1) 42%,
            rgba(20, 3, 37, 0.98) 100%
          );
        }
        .tt-evpop-logo-float {
          position: absolute;
          left: 16px;
          bottom: 10px;
          z-index: 4;
          width: 48px;
          height: 48px;
          border-radius: 50%;
          overflow: hidden;
          border: 2.5px solid #00DC7D;
          background: #140324;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5);
        }
        .tt-evpop-body {
          padding: 12px 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .tt-evpop-sub {
          font-size: 0.68rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #F4DA92;
        }
        .tt-evpop-title {
          margin: 0;
          font-family: var(--tt-font-display);
          font-style: italic;
          font-size: 1.68rem;
          font-weight: 900;
          line-height: 1.02;
          color: #FAF9F5;
        }
        .tt-evpop-desc {
          margin: 0;
          font-size: 0.83rem;
          line-height: 1.45;
          color: rgba(250, 249, 245, 0.86);
        }
        .tt-evpop-actions {
          display: flex;
          flex-direction: column;
          gap: 9px;
          margin-top: 8px;
        }
        .tt-evpop-cta {
          width: 100%;
          min-height: 50px;
          padding: 0 18px;
          border-radius: 16px;
          background: linear-gradient(180deg, #24F599 0%, #00C96F 56%, #00A85B 100%);
          color: #0D0219;
          border: 1.5px solid rgba(176, 255, 222, 0.85);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.72),
            0 5px 0 #007540,
            0 12px 26px rgba(0, 220, 125, 0.36);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          font-size: 0.92rem;
          font-weight: 900;
          letter-spacing: 0.02em;
          cursor: pointer;
          transition: transform 115ms cubic-bezier(0.22, 1.35, 0.36, 1), box-shadow 115ms ease;
        }
        .tt-evpop-cta:active {
          transform: translateY(3px) scale(0.985);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 1px 0 #007540;
        }
        .tt-evpop-close-btn {
          width: 100%;
          min-height: 40px;
          border-radius: 13px;
          background: rgba(250, 249, 245, 0.08);
          border: 1px solid rgba(250, 249, 245, 0.18);
          color: rgba(250, 249, 245, 0.82);
          font-size: 0.78rem;
          font-weight: 800;
          cursor: pointer;
        }
      `}</style>
    </div>
  );
}

/* ==========================================================================
   EDITOR RÁPIDO ADMIN DEL POP-UP GIGANTE DE EVENTO
   ========================================================================== */
export function EventAnnouncementEditorModal({
  isOpen = false,
  onClose,
  announcement = null,
  tournaments = [],
  onSave,
  onPreview,
  onNotify,
}) {
  const fileRef = useRef(null);
  const [draft, setDraft] = useState(() => normalizeEventAnnouncement(announcement));
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(normalizeEventAnnouncement(announcement));
    }
  }, [isOpen, announcement]);

  const publicTournaments = (tournaments || []).filter(
    (t) => t?.bracketResults?._pro?.visibility !== 'PRIVATE'
  );

  const handleLinkTournament = (tid) => {
    const found = publicTournaments.find((t) => t.id === tid);
    if (!found) {
      setDraft((d) => ({ ...d, tournamentId: '' }));
      return;
    }
    setDraft((d) => ({
      ...d,
      actionType: 'tournament',
      tournamentId: found.id,
      title: found.name,
      subtitle: `${found.clubName} · ${found.dateLabel} · S/ ${found.entryFee}`,
      description: `Categorías: ${found.categoryLabel}. Inscríbete o sigue las llaves y el marcador punto a punto en vivo.`,
      imageUrl: found.banner || found.bannerUrl || ASSETS.torneoApertura,
      ctaLabel: found.status === 'IN_PLAY' ? 'Ver Llaves en Vivo' : 'Ir al Torneo e Inscribirme',
      badge: found.status === 'IN_PLAY' ? '● TORNEO EN VIVO' : '🏆 INSCRIPCIONES ABIERTAS',
    }));
  };

  const handlePickImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadCompressedMedia(file, 'sponsors', `event-${Date.now()}`);
      if (url) {
        setDraft((d) => ({ ...d, imageUrl: url }));
        if (onNotify) onNotify('Imagen del anuncio subida correctamente.', 'success');
      }
    } catch {
      if (onNotify) onNotify('No se pudo subir esa imagen.', 'warning');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (draft.active && draft.title.trim().length < 3) {
      if (onNotify) onNotify('Escribe un título para el anuncio del evento.', 'warning');
      return;
    }
    const payload = normalizeEventAnnouncement({
      ...draft,
      id: `ev-${Date.now()}`,
      updatedAt: new Date().toISOString(),
    });
    if (onSave) onSave(payload);
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        payload.active
          ? 'Pop-up Gigante de Evento ACTIVADO para todos los jugadores.'
          : 'Pop-up Gigante de Evento apagado.',
        'success'
      );
    }
    if (onClose) onClose();
  };

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title="Pop-up Gigante de Evento"
      subtitle="Anuncio al abrir la app (estilo Clash Royale · visible para todos)"
      icon={<IconBadge name="trophy" variant="emerald" size={38} />}
      isWide
      isTopLayer
    >
      <form onSubmit={handleSubmit} className="tt-ev-ed-form">
        <label className="tt-ev-switch-row">
          <div>
            <strong>Activar Pop-up al abrir la app</strong>
            <small>Aparece automáticamente a todos los jugadores (incluidos VIP).</small>
          </div>
          <input
            type="checkbox"
            checked={draft.active}
            onChange={(e) => setDraft((d) => ({ ...d, active: e.target.checked }))}
          />
        </label>

        {publicTournaments.length > 0 && (
          <div className="tt-ev-field">
            <label>Autocompletar desde un Torneo Oficial</label>
            <select
              className="tt-pay-select"
              value={draft.tournamentId}
              onChange={(e) => handleLinkTournament(e.target.value)}
            >
              <option value="">— Personalizado / Elegir torneo —</option>
              {publicTournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.dateLabel})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="tt-ev-grid-2">
          <div className="tt-ev-field">
            <label>Etiqueta de urgencia</label>
            <input
              type="text"
              className="tt-input"
              value={draft.badge}
              onChange={(e) => setDraft((d) => ({ ...d, badge: e.target.value }))}
              placeholder="🏆 NUEVO CAMPEONATO"
            />
          </div>
          <div className="tt-ev-field">
            <label>Frecuencia de aparición</label>
            <select
              className="tt-pay-select"
              value={draft.frequency}
              onChange={(e) => setDraft((d) => ({ ...d, frequency: e.target.value }))}
            >
              <option value="always">Siempre al abrir (Día del evento)</option>
              <option value="daily">1 vez al día (Recomendado)</option>
              <option value="once">Solo 1 vez por jugador</option>
            </select>
          </div>
        </div>

        <div className="tt-ev-field">
          <label>Título gigante</label>
          <input
            type="text"
            className="tt-input"
            value={draft.title}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            placeholder="Ej. Campeonato Singles Los Huancas"
          />
        </div>

        <div className="tt-ev-field">
          <label>Subtítulo (Fecha, sede o cuota)</label>
          <input
            type="text"
            className="tt-input"
            value={draft.subtitle}
            onChange={(e) => setDraft((d) => ({ ...d, subtitle: e.target.value }))}
            placeholder="Ej. Sáb 28 Nov · S/ 50 · 6 Categorías"
          />
        </div>

        <div className="tt-ev-field">
          <label>Mensaje breve</label>
          <textarea
            className="tt-input"
            rows={2}
            value={draft.description}
            onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
            placeholder="Ej. Inscripciones abiertas hasta el viernes 6:00 p. m. Sigue las llaves en vivo."
          />
        </div>

        <div className="tt-ev-grid-2">
          <div className="tt-ev-field">
            <label>Texto del botón grande</label>
            <input
              type="text"
              className="tt-input"
              value={draft.ctaLabel}
              onChange={(e) => setDraft((d) => ({ ...d, ctaLabel: e.target.value }))}
              placeholder="Ir al Torneo"
            />
          </div>
          <div className="tt-ev-field">
            <label>Al tocar el botón lleva a</label>
            <select
              className="tt-pay-select"
              value={draft.actionType}
              onChange={(e) => setDraft((d) => ({ ...d, actionType: e.target.value }))}
            >
              <option value="tournament">Abrir el Torneo vinculado</option>
              <option value="master">Master Top 8</option>
              <option value="retos">Retos y Cartelera</option>
              <option value="sedes">Sedes y Coaches</option>
              <option value="shop">Pro Shop</option>
            </select>
          </div>
        </div>

        <div className="tt-ev-grid-2">
          <div className="tt-ev-field">
            <label>Auto-apagar después del día (opcional)</label>
            <input
              type="date"
              className="tt-input"
              value={draft.expiresAt}
              onChange={(e) => setDraft((d) => ({ ...d, expiresAt: e.target.value }))}
            />
          </div>
          <div className="tt-ev-field">
            <label>Imagen / Afiche del Evento</label>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handlePickImage}
            />
            <button
              type="button"
              className="tt-btn tt-btn-secondary tt-btn-sm"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              <TTIcon name="camera" size={15} />
              <span>{uploading ? 'Subiendo...' : 'Subir Afiche'}</span>
            </button>
          </div>
        </div>

        <div className="tt-ev-ed-actions">
          {onPreview && (
            <button
              type="button"
              className="tt-btn tt-btn-secondary"
              style={{ flex: 1 }}
              onClick={() => {
                if (!draft.title.trim()) {
                  if (onNotify) onNotify('Pon un título para ver la vista previa.', 'info');
                  return;
                }
                onPreview(draft);
              }}
            >
              Vista Previa
            </button>
          )}
          <button type="submit" className="tt-btn tt-btn-primary" style={{ flex: 1.4 }}>
            Guardar Configuración
          </button>
        </div>
      </form>

      <style>{`
        .tt-ev-ed-form {
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .tt-ev-switch-row {
          padding: 12px 13px;
          border-radius: 15px;
          background: rgba(0, 220, 125, 0.12);
          border: 1px solid rgba(0, 220, 125, 0.42);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          cursor: pointer;
        }
        .tt-ev-switch-row strong { display: block; font-size: 0.84rem; }
        .tt-ev-switch-row small { display: block; font-size: 0.7rem; opacity: 0.78; }
        .tt-ev-switch-row input { width: 22px; height: 22px; accent-color: #00DC7D; flex-shrink: 0; }
        .tt-ev-grid-2 {
          display: grid;
          grid-template-columns: 1fr;
          gap: 10px;
        }
        @media (min-width: 520px) {
          .tt-ev-grid-2 { grid-template-columns: 1fr 1fr; }
        }
        .tt-ev-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .tt-ev-field label {
          font-size: 0.72rem;
          font-weight: 800;
          color: var(--tt-text-muted);
        }
        .tt-ev-ed-actions {
          display: flex;
          gap: 9px;
          padding-top: 4px;
        }
      `}</style>
    </ModalPortal>
  );
}

export default EventAnnouncementModal;
