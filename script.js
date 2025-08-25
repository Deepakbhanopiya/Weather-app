 // ========= Utilities =========
const $ = (s)=>document.querySelector(s);
const fmt = (n)=>Math.round(n);
const state = {
  unit: 'c', // 'c' or 'f'
  place: null,
  data: null,
  selectedIndex: 0,
  refreshTimer: null
};

const WMO = {
  0:['Clear','☀'], 1:['Mainly clear','🌤'], 2:['Partly cloudy','⛅'], 3:['Overcast','☁'],
  45:['Fog','🌫'], 48:['Depositing rime fog','🌫'],
  51:['Light drizzle','🌦'], 53:['Drizzle','🌦'], 55:['Heavy drizzle','🌧'],
  56:['Freezing drizzle','🌧'],58:['Freezing drizzle','🌧'],
  61:['Light rain','🌧'], 63:['Rain','🌧'], 65:['Heavy rain','🌧'],
  66:['Freezing rain','🌧'], 67:['Freezing rain','🌧'],
  71:['Light snow','🌨'], 73:['Snow','🌨'], 75:['Heavy snow','❄'],
  77:['Snow grains','🌨'], 80:['Rain showers','🌧'], 81:['Rain showers','🌧'], 82:['Heavy showers','🌧'],
  85:['Snow showers','🌨'], 86:['Heavy snow showers','❄'],
  95:['Thunderstorm','⛈'], 96:['Thunder w/ hail','⛈'], 99:['Thunder w/ hail','⛈']
};

function iconFor(code){
  return (WMO[code]||['—','❔'])[1];
}
function textFor(code){
  return (WMO[code]||['Unknown','❔'])[0];
}
function formatDate(iso, tz){
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString(undefined,{weekday:'short', day:'2-digit', month:'short'});
}

// ========= API Calls =========
async function geocode(name){
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=5&language=en&format=json`;

  const res = await fetch(url);
  if(!res.ok) throw new Error('Geocoding failed');
  const j = await res.json();
  if(!j.results || !j.results.length) throw new Error('No place found');
  return j.results[0]; // pick best match
}

function buildForecastURL({latitude, longitude}){
  const tempUnit = state.unit==='f' ? 'fahrenheit' : 'celsius';
  const windUnit = state.unit==='f' ? 'mph' : 'kmh';
  const precipUnit = 'mm';
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', latitude);
  url.searchParams.set('longitude', longitude);
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('current', ['temperature_2m','apparent_temperature','relative_humidity_2m','is_day','weather_code','wind_speed_10m','precipitation'].join(','));
  url.searchParams.set('hourly', ['temperature_2m','apparent_temperature','relative_humidity_2m','precipitation','weather_code','wind_speed_10m'].join(','));
  url.searchParams.set('daily', ['weather_code','temperature_2m_max','temperature_2m_min','apparent_temperature_max','apparent_temperature_min','precipitation_sum','wind_speed_10m_max','sunrise','sunset'].join(','));
  url.searchParams.set('temperature_unit', tempUnit);
  url.searchParams.set('wind_speed_unit', windUnit);
  url.searchParams.set('precipitation_unit', precipUnit);
  url.searchParams.set('past_days', '1'); // include yesterday
  url.searchParams.set('forecast_days', '14');
  return url.toString();
}

async function getForecast(place){
  $('#loader').classList.add('show');
  try{
    const url = buildForecastURL(place);
    const res = await fetch(url);
    if(!res.ok) throw new Error('Weather fetch failed');
    const data = await res.json();
    state.data = data; 
    renderAll(place, data);
    scheduleAutoRefresh();
  }catch(err){
    alert(err.message||'Something went wrong');
  }finally{
    $('#loader').classList.remove('show');
  }
}

function scheduleAutoRefresh(){
  if(state.refreshTimer) clearInterval(state.refreshTimer);
  state.refreshTimer = setInterval(()=>{
    if(state.place) getForecast(state.place);
  }, 10*60*1000); // 10 minutes
}

// ========= Renderers =========
function renderAll(place, data){
  state.place = place;
  const city = [place.name, place.admin1, place.country_code].filter(Boolean).join(', ');
  $('#where').textContent = city;

  // Build day list (yesterday + forecast)
  const daysWrap = $('#days');
  daysWrap.innerHTML = '';
  const times = data.daily.time;
  const todayISO = new Date().toISOString().slice(0,10);
  let todayIdx = Math.max(0, times.indexOf(todayISO));
  state.selectedIndex = todayIdx; // default today

  times.forEach((t, idx)=>{
    const el = document.createElement('button');
    el.className = 'card day-card';
    el.innerHTML = `
      <div class="row" style="justify-content:space-between">
        <span>${formatDate(t)}</span>
        <span class="ico">${iconFor(data.daily.weather_code[idx])}</span>
      </div>
      <div class="range" style="margin-top:6px">
        ${fmt(data.daily.temperature_2m_max[idx])}° / ${fmt(data.daily.temperature_2m_min[idx])}°
      </div>
      <div class="range">💧 ${data.daily.precipitation_sum[idx]} mm</div>
    `;
    el.onclick = ()=>{ state.selectedIndex = idx; renderDay(idx); highlight(); };
    daysWrap.appendChild(el);
  });
  highlight();

  renderCurrent();
  renderDay(state.selectedIndex);
  persist();
}

function highlight(){
  document.querySelectorAll('.day-card').forEach((c,i)=>{
    c.classList.toggle('active', i===state.selectedIndex);
  });
}

// ✅ Added: renderDay function
function renderDay(idx){
  const daily = state.data.daily;
  const dayDate = formatDate(daily.time[idx]);
  const code = daily.weather_code[idx];
  const maxT = fmt(daily.temperature_2m_max[idx]);
  const minT = fmt(daily.temperature_2m_min[idx]);
  const precip = daily.precipitation_sum[idx];
  const wind = daily.wind_speed_10m_max[idx];
  const sunrise = daily.sunrise[idx].split('T')[1];
  const sunset = daily.sunset[idx].split('T')[1];

  // Example: fill details in HTML
  $('#day-date').textContent = dayDate;
  $('#day-ico').textContent = iconFor(code);
  $('#day-desc').textContent = textFor(code);
  $('#day-temp').textContent = `${maxT}° / ${minT}°`;
  $('#day-precip').textContent = `💧 ${precip} mm`;
  $('#day-wind').textContent = `Wind ${wind} ${state.unit==='f'?'mph':'km/h'}`;
  $('#day-sun').textContent = `🌅 ${sunrise} / 🌇 ${sunset}`;
}

function renderCurrent(){
  const c = state.data.current;
  $('#current-ico').textContent = iconFor(c.weather_code);
  $('#current-temp').textContent = `${fmt(c.temperature_2m)}°`;
  $('#current-desc').textContent = textFor(c.weather_code);
  $('#current-wind').textContent = `Wind ${fmt(c.wind_speed_10m)} ${state.unit==='f'?'mph':'km/h'}`;
  $('#current-hum').textContent = `Humidity ${fmt(c.relative_humidity_2m)}%`;
  $('#current-precip').textContent = `Precip ${c.precipitation} mm`;
}

// ========= Persistence =========
function persist(){
  localStorage.setItem('weathernow', JSON.stringify({
    unit: state.unit,
    place: state.place
  }));
}
function restore(){
  try{
    const j = JSON.parse(localStorage.getItem('weathernow'));
    if(j){ state.unit = j.unit||'c'; $('#switch').dataset.unit = state.unit; if(j.place){ state.place = j.place; getForecast(state.place);} }
  }catch{ /* ignore */ }
}

// ========= Events =========
$('#switch').addEventListener('click', ()=>{
  state.unit = (state.unit==='c')?'f':'c';
  $('#switch').dataset.unit = state.unit;
  persist();
  if(state.place) getForecast(state.place);
});
$('#search').addEventListener('click', async ()=>{
  const name = $('#q').value.trim();
  if(!name) return;
  try{
    const place = await geocode(name);
    await getForecast(place);
  }catch(e){ alert(e.message||'Place not found'); }
});
$('#q').addEventListener('keydown', (e)=>{ if(e.key==='Enter') $('#search').click(); });

$('#geo').addEventListener('click', ()=>{
  if(!navigator.geolocation){ return alert('Geolocation not supported'); }
  navigator.geolocation.getCurrentPosition(async (pos)=>{
    const {latitude, longitude} = pos.coords;
    const place = {name:'My location', latitude, longitude, country_code:'', admin1:''};
    await getForecast(place);
  }, (err)=>{
    alert('Location denied');
  }, {enableHighAccuracy:true, timeout:10000});
});

$('#prev').addEventListener('click', ()=>{ if(state.selectedIndex>0){ state.selectedIndex--; renderDay(state.selectedIndex);} });
$('#next').addEventListener('click', ()=>{ const max = state.data?.daily?.time?.length-1||0; if(state.selectedIndex<max){ state.selectedIndex++; renderDay(state.selectedIndex);} });
window.addEventListener('keydown', (e)=>{
  if(e.key==='ArrowLeft') $('#prev').click();
  if(e.key==='ArrowRight') $('#next').click();
});

// Kickoff
restore();
