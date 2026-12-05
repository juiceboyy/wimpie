/**
 * Wimpie & de Domino's - Flyer Landingspagina /dagbesteding
 * Verzorgt Lucide-iconen, delen/kopiëren en Netlify Form AJAX-verzending met reCAPTCHA-controle.
 */

function initDagbesteding() {
  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    lucide.createIcons();
  } else {
    const iconInterval = setInterval(() => {
      if (typeof lucide !== 'undefined' && lucide.createIcons) {
        clearInterval(iconInterval);
        lucide.createIcons();
      }
    }, 100);
    setTimeout(() => clearInterval(iconInterval), 10000);
  }

  const toast = document.getElementById('toast-feedback');
  let toastTimer = null;

  function showToast(message = 'Link gekopieerd naar klembord') {
    if (!toast) return;
    const toastText = document.getElementById('toast-message-text');
    if (toastText) toastText.textContent = message;

    if (toastTimer) clearTimeout(toastTimer);
    toast.classList.remove('opacity-0', 'translate-y-2', 'pointer-events-none');
    toast.classList.add('opacity-100', 'translate-y-0');

    toastTimer = setTimeout(() => {
      toast.classList.remove('opacity-100', 'translate-y-0');
      toast.classList.add('opacity-0', 'translate-y-2', 'pointer-events-none');
    }, 2800);
  }

  const shareBtn = document.getElementById('share-btn');
  if (shareBtn) {
    shareBtn.addEventListener('click', async () => {
      const shareData = {
        title: "Wimpie & de Domino's - Muzikale dagbesteding op donderdag",
        text: "Vanaf 21 januari ook open op donderdag in Amsterdam. Kom sfeer proeven!",
        url: window.location.href,
      };

      if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
        try {
          await navigator.share(shareData);
        } catch (err) {
          if (err.name !== 'AbortError') copyToClipboard();
        }
      } else {
        copyToClipboard();
      }
    });
  }

  function copyToClipboard() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(window.location.href)
        .then(() => showToast('Link gekopieerd naar klembord'))
        .catch(() => fallbackCopyText(window.location.href));
    } else {
      fallbackCopyText(window.location.href);
    }
  }

  function fallbackCopyText(text) {
    const tempInput = document.createElement('input');
    tempInput.value = text;
    tempInput.setAttribute('readonly', '');
    tempInput.style.position = 'absolute';
    tempInput.style.left = '-9999px';
    document.body.appendChild(tempInput);
    tempInput.select();
    try {
      document.execCommand('copy');
      showToast('Link gekopieerd naar klembord');
    } catch {
      showToast('Kopiëren niet gelukt');
    }
    document.body.removeChild(tempInput);
  }

  const form = document.getElementById('dagbesteding-form');
  const statusDiv = document.getElementById('dagbesteding-status');
  const submitBtn = document.getElementById('dagbesteding-submit-btn');

  if (!form) return;

  function setStatus(kind, message) {
    if (!statusDiv) return;
    const styles = kind === 'success'
      ? 'p-4 rounded-xl bg-emerald-950/60 shadow-[0_0_0_1px_rgba(16,185,129,0.35)] text-emerald-300 text-sm font-medium'
      : 'p-4 rounded-xl bg-rose-950/60 shadow-[0_0_0_1px_rgba(244,63,94,0.35)] text-rose-300 text-sm font-medium';
    statusDiv.className = styles;
    statusDiv.textContent = message;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const recaptchaField = form.querySelector('[name="g-recaptcha-response"]');
    if (recaptchaField && !recaptchaField.value.trim()) {
      setStatus('error', 'Vink eerst "Ik ben geen robot" aan voordat je verzendt.');
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
      submitBtn.textContent = 'Bezig met verzenden...';
    }

    if (statusDiv) {
      statusDiv.className = 'hidden p-4 rounded-xl text-sm font-medium';
      statusDiv.textContent = '';
    }

    const formData = new FormData(form);

    try {
      const response = await fetch('/dagbesteding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(formData).toString(),
      });

      if (!response.ok) throw new Error('Verzenden mislukt');

      form.reset();
      if (typeof grecaptcha !== 'undefined' && grecaptcha.reset) grecaptcha.reset();

      setStatus('success', 'Bedankt! We hebben je bericht ontvangen en nemen snel contact op.');
      showToast('Aanmelding verzonden!');

      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
        submitBtn.innerHTML = '<i data-lucide="check" class="w-4 h-4"></i><span>Verzonden</span>';
        if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
      }
    } catch (err) {
      console.error('Dagbesteding formulier fout:', err);
      setStatus('error', 'Er ging iets mis bij het verzenden. Bel Auck gerust op 06-28143815 of mail naar wimpieweg@gmail.com.');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
        submitBtn.innerHTML = '<i data-lucide="send" class="w-4 h-4"></i><span>Opnieuw proberen</span>';
        if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
      }
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initDagbesteding);
} else {
  initDagbesteding();
}
