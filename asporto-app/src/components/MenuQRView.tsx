import { useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { useNavigate } from 'react-router-dom';
import { Campo, Testata } from './gestione/Pezzi';
import { campo } from './gestione/stile';
import { btnOro } from './sala/ui';

const BASE_URL = window.location.origin;

const WIFI_SSID = 'IlGirasole';
const WIFI_PASSWORD = 'ilgirasole2022';
const WIFI_QR_VALUE = `WIFI:T:WPA;S:${WIFI_SSID};P:${WIFI_PASSWORD};;`;

export default function MenuQRView() {
  const navigate = useNavigate();
  const [tableName, setTableName] = useState('');
  const tavolo = tableName.trim();

  const url = tavolo
    ? `${BASE_URL}/menu?tavolo=${encodeURIComponent(tavolo)}`
    : `${BASE_URL}/menu`;

  const scarica = () => {
    const canvas = document.querySelector('[data-qr="menu"] canvas');
    if (!(canvas instanceof HTMLCanvasElement)) return;
    const link = document.createElement('a');
    link.download = `QR-${tavolo || 'menu'}.png`;
    link.href = canvas.toDataURL();
    link.click();
  };

  return (
    <div className="min-h-dvh bg-charcoal text-white px-4 py-4 md:px-8 md:py-6">
      <div className="max-w-3xl mx-auto flex flex-col gap-4">
        <Testata titolo="QR per i clienti" onIndietro={() => navigate('/')} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <section className="p-4 rounded-[20px] bg-surface flex flex-col items-center gap-3 text-center">
            <h2 className="text-xl font-bold">{tavolo ? `Menu, tavolo ${tavolo}` : 'Menu'}</h2>
            <div data-qr="menu" className="bg-white p-4 rounded-2xl"><QRCodeCanvas value={url} size={200} bgColor="#ffffff" fgColor="#1a1a1a" level="M" /></div>
            <p className="text-[15px] text-gray-300 break-all">{url}</p>
            <div className="w-full text-left"><Campo nome="Tavolo, se serve"><input type="text" value={tableName} onChange={e => setTableName(e.target.value)} placeholder="5" className={campo} /></Campo></div>
            <button onClick={scarica} className={`${btnOro} w-full h-14 text-lg`}>Scarica il QR</button>
          </section>
          <section className="p-4 rounded-[20px] bg-surface flex flex-col items-center gap-3 text-center">
            <h2 className="text-xl font-bold">WiFi ospiti</h2>
            <div data-qr="wifi" className="bg-white p-4 rounded-2xl"><QRCodeCanvas value={WIFI_QR_VALUE} size={200} bgColor="#ffffff" fgColor="#1a1a1a" level="M" /></div>
            <p className="text-[17px]">Rete <strong>{WIFI_SSID}</strong><br />Password <strong>{WIFI_PASSWORD}</strong></p>
          </section>
        </div>
      </div>
    </div>
  );
}
