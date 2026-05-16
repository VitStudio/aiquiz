css_rest = '''
/* EDITOR PREVIEW CARDS */
.editor-preview-header { padding: 12px 16px; border-bottom: 1px solid var(--panel-border); font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; background: #0A0A0C; }
.editor-preview-list { flex: 1; overflow-y: auto; padding: 8px; max-height: 560px; }
.editor-preview-card { padding: 12px 14px; border-radius: var(--radius-sm); background: #111113; border: 1px solid var(--panel-border); margin-bottom: 6px; cursor: pointer; transition: all 0.15s ease; display: flex; align-items: flex-start; gap: 10px; }
.editor-preview-card:hover { border-color: rgba(255,170,51,0.3); background: #141416; }
.editor-preview-card.selected { border-color: var(--accent); background: rgba(255,170,51,0.06); }
.editor-preview-card .q-ordinal { font-family: var(--font-mono); font-size: 12px; font-weight: 700; color: var(--muted); min-width: 28px; background: #1C1C1F; border-radius: 8px; text-align: center; padding: 4px 0; }
.editor-preview-card .q-text { flex: 1; font-size: 14px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.editor-preview-card .q-meta { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
.editor-preview-card .q-type-badge { font-size: 10px; font-weight: 700; text-transform: uppercase; padding: 2px 8px; border-radius: 100px; background: #1C1C1F; color: var(--muted); letter-spacing: 0.06em; }
.editor-preview-card .q-type-badge.mcq { background: rgba(74,222,128,0.12); color: var(--ok); }
.editor-preview-card .q-type-badge.true-false { background: rgba(255,170,51,0.12); color: var(--accent); }
.editor-preview-card .q-type-badge.fill-blank { background: rgba(100,180,255,0.12); color: #64B4FF; }
.editor-preview-card .q-del-btn { opacity: 0; background: none; border: none; color: var(--danger); cursor: pointer; font-size: 16px; padding: 4px; transition: opacity 0.15s; line-height: 1; }
.editor-preview-card:hover .q-del-btn { opacity: 0.6; }
.editor-preview-card .q-del-btn:hover { opacity: 1; }

/* EDITOR DETAIL */
.editor-detail { border: 1px solid var(--panel-border); border-radius: var(--radius-md); background: #0D0D0F; padding: 20px; overflow-y: auto; max-height: 560px; }
.editor-detail-empty { text-align: center; padding: 48px 20px; color: var(--muted); }
.editor-detail-empty .empty-icon { font-size: 40px; display: block; margin-bottom: 12px; opacity: 0.5; }
.detail-form { display: flex; flex-direction: column; gap: 16px; }
.detail-form-group { display: flex; flex-direction: column; gap: 6px; }
.detail-form-group label { font-size: 13px; font-weight: 600; color: var(--accent-2); }
.detail-form-group input,
.detail-form-group textarea,
.detail-form-group select { background: #111113; border: 1px solid var(--panel-border); border-radius: var(--radius-sm); padding: 10px 12px; color: var(--text); font-family: var(--font-body); font-size: 14px; transition: border-color 0.2s; }
.detail-form-group input:focus,
.detail-form-group textarea:focus,
.detail-form-group select:focus { outline: none; border-color: var(--accent); }
.detail-form-group textarea { min-height: 60px; resize: vertical; }
.detail-form-group select { cursor: pointer; }
.detail-options-list { display: flex; flex-direction: column; gap: 8px; }
.detail-option-row { display: flex; align-items: center; gap: 8px; }
.detail-option-row input[type=radio] { accent-color: var(--ok); cursor: pointer; width: 18px; height: 18px; flex-shrink: 0; }
.detail-option-row .option-key { font-family: var(--font-mono); font-size: 12px; font-weight: 700; color: var(--muted); min-width: 20px; }
.detail-option-row input[type=text] { flex: 1; background: #111113; border: 1px solid var(--panel-border); border-radius: var(--radius-sm); padding: 8px 10px; color: var(--text); font-family: var(--font-body); font-size: 14px; transition: border-color 0.2s; }
.detail-option-row input[type=text]:focus { outline: none; border-color: var(--accent); }
.detail-option-row .correct-label { font-size: 11px; color: var(--ok); font-weight: 700; min-width: 44px; }
.detail-form-actions { display: flex; gap: 8px; margin-top: 8px; }

/* BUILDER TOOLBAR */
.builder-toolbar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }

/* MODAL */
.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.7); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; z-index: 1000; }
.modal-card { background: var(--panel); border: 1px solid var(--panel-border); border-radius: var(--radius-lg); box-shadow: var(--clay-out); padding: 28px; max-width: 440px; width: 90vw; }
.modal-card h3 { font-size: 20px; margin-bottom: 8px; }
.modal-card p { color: var(--muted); font-size: 15px; line-height: 1.5; }
.modal-actions { display: flex; gap: 10px; margin-top: 20px; justify-content: flex-end; }
.modal-actions .btn { min-width: 90px; padding: 10px 20px; font-size: 14px; }

/* SAVED QUIZZES */
.quiz-list { display: flex; flex-direction: column; gap: 8px; }
.quiz-list-item { display: flex; align-items: center; justify-content: space-between; padding: 144px 16px; background: #0D0D0F; border: 1px solid var(--panel-border); border-radius: var(--radius-sm); transition: border-color 0.15s; gap: 12px; }
.quiz-list-item:hover { border-color: rgba(255,170,51,0.2); }
.quiz-list-item .ql-info { flex: 1; min-width: 0; }
.quiz-list-item .ql-title { font-weight: 600; font-size: 15px; }
.quiz-list-item .ql-meta { font-size: 12px; color: var(--muted); margin-top: 2px; display: flex; gap: 12px; flex-wrap: wrap; }
.quiz-list-item .ql-meta span { display: flex; align-items: center; gap: 4px; }
.quiz-list-item .ql-actions { display: flex; gap: 6px; flex-shrink: 0; }
.quiz-list-item .btn-sm { padding: 6px 12px; font-size: 12px; border-radius: 8px; }

/* RESPONSIVE */
@media (max-width: 768px) {
  .app-shell { width: 92vw; margin: 12px auto 32px; }
  .panel { padding: 18px; }
  .config-grid { grid-template-columns: 1fr; }
  .editor-layout { grid-template-columns: 1fr; }
  .editor-preview-list { max-height: 300px; }
  .editor-detail { max-height: 400px; }
  .wizard-steps { gap: 4px; }
  .wizard-step { padding: 6px 12px; font-size: 11px; }
  .wizard-step-connector { width: 12px; }
  .btn { padding: 12px 20px; font-size: 14px; }
  .quiz-list-item { flex-direction: column; align-items: flex-start; }
  .quiz-list-item .ql-actions { width: 100%; justify-content: flex-end; }
}
@media (max-width: 480px) {
  .upload-zone { padding: 28px 16px; }
  .upload-zone .upload-icon { font-size: 36px; }
  .upload-zone .upload-text { font-size: 15px; }
  .action-row.between { flex-direction: column; }
  .action-row.between .btn { width: 100%; }
  .builder-toolbar { flex-direction: column; }
  .builder-toolbar .btn { width: 100%; }
}
'''
with open('quiz-builder.css', 'a') as f:
    f.write(css_rest)
