// Tailwind CSS editorial configuration
tailwind = window.tailwind || {};
tailwind.config = {
    theme: {
        extend: {
            fontFamily: {
                serif: ['Fraunces', 'serif'],
                sans: ['"Plus Jakarta Sans"', 'sans-serif'],
                mono: ['"JetBrains Mono"', 'monospace'],
            },
            colors: {
                accent: {
                    DEFAULT: '#C85A32',
                    hover: '#B34E2A',
                    muted: 'rgba(200, 90, 50, 0.15)',
                },
                canvas: '#0C0C0C',
                card: '#141414',
                paper: '#FDFBF7',
            }
        }
    }
};

let audioPlayer = null;
let isAudioPlaying = false;

function toggleReadAloud() {
    if (isAudioPlaying) {
        stopAudio();
        return;
    }

    playAudio();
}

function playAudio() {
    if (!audioPlayer) {
        audioPlayer = new Audio('audio/intro.mp3');
        audioPlayer.addEventListener('ended', () => {
            isAudioPlaying = false;
            updateTtsButton(false);
        });
        audioPlayer.addEventListener('error', () => {
            console.warn('Audiobestand kon niet worden afgespeeld, fallback naar spraaksynthese.');
            playSpeechSynthesisFallback();
        });
    }

    audioPlayer.currentTime = 0;
    audioPlayer.play().then(() => {
        isAudioPlaying = true;
        updateTtsButton(true);
    }).catch(err => {
        console.warn('Direct audio afspelen geblokkeerd of mislukt, fallback:', err);
        playSpeechSynthesisFallback();
    });
}

function stopAudio() {
    if (audioPlayer) {
        audioPlayer.pause();
        audioPlayer.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
    }
    isAudioPlaying = false;
    updateTtsButton(false);
}

function playSpeechSynthesisFallback() {
    if (!('speechSynthesis' in window)) {
        alert('Jouw browser ondersteunt helaas geen gesproken spraak.');
        isAudioPlaying = false;
        updateTtsButton(false);
        return;
    }

    window.speechSynthesis.cancel();
    const textToRead = "Welkom bij Wimpie en de Domino's! Je bent mooi zoals je bent. Kom gezellig muziek maken, zingen, drummen of gitaar spelen bij onze muziekgroep in Amsterdam. Op maandag hebben we de Band en schrijven we eigen liedjes. Op dinsdag en vanaf 21 januari ook op donderdag draait het om muziekbeleving, creativiteit, plezier en nieuwe dingen leren op een veilige plek. Wil je meedoen of kennismaken? Bel ons op 06 28 14 38 15!";

    const utterance = new SpeechSynthesisUtterance(textToRead);
    utterance.lang = 'nl-NL';
    utterance.rate = 0.9;
    utterance.pitch = 1.02;

    utterance.onend = function () {
        isAudioPlaying = false;
        updateTtsButton(false);
    };

    utterance.onerror = function () {
        isAudioPlaying = false;
        updateTtsButton(false);
    };

    window.speechSynthesis.speak(utterance);
    isAudioPlaying = true;
    updateTtsButton(true);
}

function updateTtsButton(speaking) {
    const icon = document.getElementById('tts-icon');
    const text = document.getElementById('tts-text');
    const btn = document.getElementById('tts-btn');
    if (!icon || !text || !btn) return;

    if (speaking) {
        icon.innerHTML = '<i data-lucide="square" class="w-4 h-4 text-white"></i>';
        text.textContent = 'Stop met voorlezen';
        btn.classList.add('bg-accent', 'text-white');
        btn.classList.remove('bg-white/10', 'text-neutral-200');
    } else {
        icon.innerHTML = '<i data-lucide="volume-2" class="w-4 h-4 text-accent"></i>';
        text.textContent = 'Lees voor';
        btn.classList.remove('bg-accent', 'text-white');
        btn.classList.add('bg-white/10', 'text-neutral-200');
    }

    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
}

function isRecaptchaMissing(form) {
    const field = form.querySelector('[name="g-recaptcha-response"]');
    return Boolean(field && !field.value.trim());
}

function bindNetlifyForm({ formId, submitBtnId, statusId, fallbackPath, successText, doneLabel }) {
    const form = document.getElementById(formId);
    if (!form) return;

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        const submitBtn = document.getElementById(submitBtnId);
        const statusDiv = document.getElementById(statusId);

        if (isRecaptchaMissing(form)) {
            if (statusDiv) {
                statusDiv.className = 'p-4 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-300 text-sm';
                statusDiv.textContent = 'Vink eerst "Ik ben geen robot" aan voordat u verzendt.';
                statusDiv.classList.remove('hidden');
            }
            return;
        }

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Verzenden...';
        }

        const formData = new FormData(form);
        const action = form.getAttribute('action') || window.location.pathname || fallbackPath;
        fetch(action, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(formData).toString()
        })
            .then(function (response) {
                if (!response.ok) throw new Error('Netwerkrespons was niet ok');
                if (statusDiv) {
                    statusDiv.className = 'p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-sm';
                    statusDiv.textContent = successText;
                    statusDiv.classList.remove('hidden');
                }
                form.reset();
                if (typeof grecaptcha !== 'undefined' && grecaptcha.reset) grecaptcha.reset();
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = `<i data-lucide="check" class="w-4 h-4"></i> ${doneLabel}`;
                    if (typeof lucide !== 'undefined') lucide.createIcons();
                }
            })
            .catch(function (error) {
                console.error('Formulier fout:', error);
                if (statusDiv) {
                    statusDiv.className = 'p-4 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-300 text-sm';
                    statusDiv.textContent = 'Er ging iets mis bij het verzenden. Bel ons gerust op 06-28143815 of mail naar wimpieweg@gmail.com.';
                    statusDiv.classList.remove('hidden');
                }
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<i data-lucide="send" class="w-4 h-4"></i> Probeer Opnieuw';
                    if (typeof lucide !== 'undefined') lucide.createIcons();
                }
            });
    });
}

function initBookingForm() {
    bindNetlifyForm({
        formId: 'boekingsformulier',
        submitBtnId: 'submit-btn',
        statusId: 'form-status',
        fallbackPath: '/boeken',
        successText: 'Bedankt voor uw aanvraag! We hebben uw bericht ontvangen en nemen snel contact met u op.',
        doneLabel: 'Aanvraag Verzonden'
    });
}

function initContactForm() {
    const subjectSelect = document.getElementById('contact-subject');
    if (subjectSelect) {
        const paramSubject = new URLSearchParams(window.location.search).get('onderwerp');
        if (paramSubject && Array.from(subjectSelect.options).some(opt => opt.value === paramSubject)) {
            subjectSelect.value = paramSubject;
        }
    }

    bindNetlifyForm({
        formId: 'contactformulier',
        submitBtnId: 'contact-submit-btn',
        statusId: 'contact-status',
        fallbackPath: '/contact',
        successText: 'Bedankt voor uw bericht! We hebben uw aanvraag ontvangen en nemen snel contact met u op.',
        doneLabel: 'Bericht Verzonden'
    });
}

async function initHomeShowsAvailability() {
    const cards = document.querySelectorAll('[data-home-show-slug]');
    if (!cards.length || window.location.protocol === 'file:') return;
    try {
        const res = await fetch('/api/tickets-api', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const showsMap = (data && data.shows) || {};
        cards.forEach(card => {
            const slug = card.getAttribute('data-home-show-slug');
            const info = showsMap[slug];
            if (!info) return;
            const statusEl = card.querySelector('[data-home-show-status]');
            const ctaEl = card.querySelector('[data-home-show-cta]');
            if (info.soldOut) {
                if (statusEl) {
                    statusEl.textContent = 'Uitverkocht';
                    statusEl.className = 'px-2.5 py-0.5 rounded-full text-[11px] uppercase tracking-wider text-red-400 bg-red-500/10';
                }
                if (ctaEl) {
                    ctaEl.textContent = 'Uitverkocht';
                    ctaEl.className = 'h-11 px-6 rounded-full bg-white/5 text-neutral-400 text-xs font-mono uppercase tracking-wider inline-flex items-center justify-center gap-2 transition';
                }
            } else if (info.lowStock && statusEl) {
                statusEl.textContent = info.remaining === 1
                    ? 'Nog 1 kaart beschikbaar'
                    : `Nog ${info.remaining} kaarten beschikbaar`;
                statusEl.className = 'px-2.5 py-0.5 rounded-full text-[11px] uppercase tracking-wider text-amber-300 bg-amber-500/15';
            }
        });
    } catch (_) { /* negeer als offline */ }
}

function initApp() {
    initBookingForm();
    initContactForm();
    initHomeShowsAvailability();

    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    } else {
        const interval = setInterval(() => {
            if (typeof lucide !== 'undefined') {
                clearInterval(interval);
                lucide.createIcons();
            }
        }, 100);
        setTimeout(() => clearInterval(interval), 10000);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
