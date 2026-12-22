// Inline GA4 bootstrap shared by the three sites.
//
// GA4 is configured only once Nuxt has normalized the initial route (app.vue calls
// window.__startIconGA from onNuxtReady), with a 4.5 s fallback for slow hydration.
// gtag.js drops an `event` command that reaches it before any `config`, so events
// fired earlier (sponsor_impression on a card already on screen, ai_referral on
// landing) are held here and queued straight after `config`, in their original order.
export function gaSnippet(id) {
  return (
    "window.dataLayer=window.dataLayer||[];" +
    "var __gaHeld=[];" +
    "function gtag(){if(__gaHeld&&arguments[0]==='event'){__gaHeld.push(arguments);return}dataLayer.push(arguments)}" +
    "gtag('js',new Date());" +
    "window.__startIconGA=function(){delete window.__startIconGA;" +
    `gtag('config','${id}');` +
    "var h=__gaHeld;__gaHeld=null;for(var i=0;i<h.length;i++)dataLayer.push(h[i]);" +
    "var s=document.createElement('script');s.async=true;" +
    `s.src='https://www.googletagmanager.com/gtag/js?id=${id}';` +
    "document.head.appendChild(s)};" +
    "setTimeout(function(){if(window.__startIconGA)window.__startIconGA()},4500);"
  );
}
