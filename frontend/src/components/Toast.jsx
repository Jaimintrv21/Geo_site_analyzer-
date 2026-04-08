export default function Toast({ toasts }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-container">
      {toasts.map(t => (
        <div key={t.id} className={`toast toast-${t.type}`}>
          {t.type === 'error'   ? '❌ ' : t.type === 'success' ? '✅ ' : 'ℹ️ '}
          {t.msg}
        </div>
      ))}
    </div>
  );
}
