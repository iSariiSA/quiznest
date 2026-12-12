function receiveUpdates(state) {
  updateState = state;
  const section = $('#update-settings');
  if (section) section.innerHTML = updateSettings();
  setTimeout(maybeShowUpdate, 0);
}
function updateSettings() {
  const s = updateState;
  if (!s) return `<p class="muted">${trHtml('Update settings are loading.', {})}</p>`;
  return `<div class="update-heading"><h2>${trHtml('Updates', {})}</h2>${button(s.checking ? tr('Checking…') : tr('Check for updates'), 'checkUpdates', 'secondary', s.checking ? 'disabled' : '')}</div><label class="update-preference"><input id="automatic-updates" type="checkbox" ${s.automatic ? 'checked' : ''}> ${trHtml('Check automatically every two days', {})}</label><p class="muted">${trHtml('Optional internet access to GitHub for public release information. Study material stays on this computer. Automatic checking is off until you choose it.', {})}</p><p class="update-status" role="status">${esc(s.message)}${s.lastChecked ? tr(' Last successful check: {value0}.', {value0: esc(i18n.date(s.lastChecked, {dateStyle: 'medium', timeStyle: 'short'}))}) : ''}</p>${s.warning ? `<p class="muted">${esc(s.warning)}</p>` : ''}${s.available ? button(tr('View update {value0}', {value0: esc(s.available.version)}), 'viewUpdate', 'text') : ''}`;
}
function showUpdate() {
  if (!updateState?.available) return;
  const v = updateState.available.version;
  updateShown = v;
  showModal(
    tr('Update available'),
    `<p>${trHtml('Version', {})} <strong>${esc(v)}</strong> ${trHtml('is available. Installed version: {value1}.', {value1: esc(meta.version)})}</p><p>${trHtml('Download opens the Quiznet release page on GitHub in your browser. Run', {})} <strong>${'Quiznet-Setup.exe'}</strong> ${trHtml('when you are ready; it updates the existing app and preserves your study data.', {})}</p><p class="muted">${trHtml('The installer is currently unsigned. Installation is your choice and never starts automatically.', {})}</p>`,
    `${button(tr('Skip this version'), 'skipUpdate', 'text', `data-version="${esc(v)}"`)}${button(tr('Later'), 'laterUpdate', 'secondary', `data-version="${esc(v)}"`)}${button(tr('Download update'), 'downloadUpdate', 'primary', `data-version="${esc(v)}"`)}`
  );
  modal.updateVersion = v;
}
function maybeShowUpdate() {
  if (
    !data ||
    !updateState?.notify ||
    updateState.checking ||
    updateShown === updateState.available?.version ||
    busy ||
    modal ||
    editor ||
    !['home', 'library', 'settings'].includes(view.page) ||
    data.activeSession?.timing?.runningSince != null
  )
    return;
  showUpdate();
}
async function checkForUpdates() {
  receiveUpdates({...updateState, checking: true, message: tr('Checking GitHub for updates…')});
  try {
    const state = await api.checkUpdates();
    receiveUpdates(state);
    if (view.page === 'settings') {
      if (state.available && state.status === 'available' && !modal && !editor && !busy) showUpdate();
      else if (!state.available || state.status !== 'available') toast(state.message);
    }
  } catch (error) {
    try {
      receiveUpdates(await api.getUpdates());
    } catch {}
    if (view.page === 'settings') toast(error.message);
  }
}
function postponeUpdateDialog() {
  if (!modal?.updateVersion) return;
  const v = modal.updateVersion;
  modal.updateVersion = null;
  if (updateState) updateState.notify = false;
  api
    .remindUpdate('later', v)
    .then(state => {
      updateShown = null;
      receiveUpdates(state);
    })
    .catch(error => toast(error.message));
}
