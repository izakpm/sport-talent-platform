import CoachDirectory from "../CoachDirectory";
import s from "../../coaches/workspace.module.css";
export default function Page(){return <div className={s.workspace}><header className={s.header}><div><p className={s.eyebrow}>Your organisation</p><h1>Coaches</h1><p>The people behind your teams.</p></div></header><CoachDirectory /></div>;}
