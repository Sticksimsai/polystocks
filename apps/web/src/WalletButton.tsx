import { useEffect, useState } from "react";
import { WalletPicker } from "./FundTicket";
import { disconnect, restore, shortAddr, useWallet } from "./lib/wallet";

/** Top-bar wallet control: connect, show the address, disconnect. */
export default function WalletButton() {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => { void restore(); }, []);
  if (!w.address) {
    return (
      <>
        <button type="button" className="wbtn" onClick={() => setOpen(true)}>Connect</button>
        {open && <WalletPicker onClose={() => setOpen(false)} />}
      </>
    );
  }
  return (
    <div className="wbtn-wrap">
      <button type="button" className="wbtn on" aria-expanded={menu} onClick={() => setMenu((m) => !m)}><span className="dot dot-live" />{shortAddr(w.address)}</button>
      {menu && (
        <div className="wmenu" role="menu" onMouseLeave={() => setMenu(false)}>
          <a role="menuitem" href={`https://solscan.io/account/${w.address}`} target="_blank" rel="noreferrer">View on Solscan</a>
          <button role="menuitem" type="button" onClick={() => { navigator.clipboard?.writeText(w.address!); setMenu(false); }}>Copy address</button>
          <button role="menuitem" type="button" onClick={() => { void disconnect(); setMenu(false); }}>Disconnect</button>
        </div>
      )}
    </div>
  );
}
