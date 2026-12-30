import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, ArrowDownLeft, ChevronLeft, ChevronRight, Wallet, House, ShoppingBasket, BusFront, Plus, Users, Target, CalendarDays, Laptop, Smartphone, Check, Download } from 'lucide-react';
import './landing.css';

const months = [
  { month: 'Março', income: 32500, costs: [9200, 6400, 2400] },
  { month: 'Abril', income: 35000, costs: [9500, 7800, 2700] },
  { month: 'Maio', income: 38000, costs: [10500, 7200, 2300] },
];
const categories = [
  { icon: House, label: 'Casa', color: '#ab3c20' },
  { icon: ShoppingBasket, label: 'Alimentação', color: '#eb9a43' },
  { icon: BusFront, label: 'Transporte', color: '#297469' },
];
const money = (amount: number) => amount.toLocaleString('en-US').replaceAll(',', ' ') + ' MT';

function Example() {
  const [index, select] = useState(1);
  const { month, income, costs } = months[index];
  const total = costs.reduce((sum, cost) => sum + cost, 0);
  return <section className="mt-example" aria-label="Exemplo interativo de despesas mensais">
    <div className="mt-paper">
      <div className="mt-month">
        <div><strong>Família Matola</strong><small>Dados de exemplo</small></div>
        <div className="mt-switch">
          <button aria-label="Mês anterior" disabled={!index} onClick={()=>select(index-1)}><ChevronLeft size={17}/></button>
          <b key={month}>{month}</b>
          <button aria-label="Mês seguinte" disabled={index===months.length-1} onClick={()=>select(index+1)}><ChevronRight size={17}/></button>
        </div>
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div key={month} className="mt-totals">
          <div><span><ArrowDownLeft size={16}/> Receitas</span><strong>{money(income)}</strong></div>
          <div><span><ArrowUpRight size={16}/> Despesas</span><strong>{money(total)}</strong></div>
        </div>
        <b>Despesas por categoria</b>
        <div className="mt-bar" aria-hidden="true">{categories.map(({color,label},i)=><i key={label} style={{background:color,width:costs[i]/total*100+'%'}}/>)}</div>
        {categories.map(({icon:Icon,label,color},i)=><div className="mt-cost" key={label}>
          <span style={{color,background:color+'16'}}><Icon size={17}/></span>{label}<b>{money(costs[i])}</b>
        </div>)}
      </div>
    </div>
    <div className="mt-goal"><span><Target size={25}/></span><div><strong>Material escolar</strong><small>4 500 de 6 000 MT</small></div><b>75%</b></div>
  </section>;
}

const features = [
  {icon:Users, title:'Um perfil para cada pessoa', text:'Crie perfis para os membros da família e escolha quem pode consultar os registos de cada um.'},
  {icon:CalendarDays, title:'Contas que se repetem', text:'Registe a renda, as propinas ou a mensalidade da internet como despesas recorrentes.'},
  {icon:Target, title:'Metas e orçamentos', text:'Defina quanto quer gastar no mercado e acompanhe o que já conseguiu poupar para uma meta.'},
];
const questions = [
  ['Como instalo no Android?', 'No telemóvel, toque em “Baixar APK” e abra o ficheiro Financas-MT.apk. A aplicação requer Android 8 ou superior e aparece como Finanças MT. Pode instalá-la ao lado da aplicação original.'],
  ['Como atualizo a app no Android?', 'A partir da versão 1.0.5, toque em Atualizar quando aparecer o aviso ou vá a Mais → Conta & Família → Atualizações → Procurar atualização. Confirme a instalação no Android. Se usa uma versão anterior, baixe o APK aqui e abra o ficheiro para atualizar sem desinstalar.'],
  ['Posso usar o Finanças MT sozinho?', 'Sim. Pode criar uma família só com o seu perfil e adicionar outras pessoas quando quiser.'],
  ['Preciso de ligar a minha conta bancária?', 'Não. Introduz os valores manualmente. O Finanças MT organiza os seus registos e não movimenta dinheiro.'],
  ['Posso registar despesas sem internet?', 'Sim. Depois de entrar na conta, pode fazer registos offline. Volte a ligar o dispositivo à internet para sincronizar as alterações.'],
  ['Como crio a minha conta?', 'Escolha “Criar família”, indique o nome da família e crie o seu perfil de administrador. Depois de entrar, confirme o seu e-mail de recuperação em Conta.'],
];
function DownloadApk() {
  return <a className="mt-download" href="/Financas-MT.apk" download="Financas-MT.apk">
    <Download size={18} aria-hidden="true"/> Baixar APK
  </a>;
}

function Brand() {
  return <a className="mt-brand" href="#inicio"><span><Wallet size={23}/></span>Finanças MT</a>;
}
export default function Landing() {
  return <div className="mt-site" id="inicio">
    <header className="mt-shell">
      <Brand/>
      <nav aria-label="Apresentação"><a href="#funcionalidades">Funcionalidades</a><a href="#como">Como funciona</a><a href="#duvidas">Dúvidas</a></nav>
      <div className="mt-actions"><Link to="/login">Entrar</Link><Link to="/criar-familia" className="mt-primary">Criar família <ArrowRight size={16}/></Link></div>
    </header>
    <main>
      <section className="mt-hero">
        <div className="mt-scene" aria-hidden="true"/>
        <div className="mt-shell mt-hero-grid">
          <div className="mt-copy">
            <div className="mt-caption"><span/> Registos em meticais</div>
            <h1>As contas da casa,<br/><em>num só lugar.</em></h1>
            <p>Registe as despesas e receitas da família, veja para onde vai o dinheiro e acompanhe as metas do mês.</p>
            <div className="mt-actions"><Link to="/criar-familia" className="mt-primary">Criar família <ArrowRight size={19}/></Link><DownloadApk/></div>
            <small>Na Web e no Android · Valores em meticais</small>
          </div>
          <Example/>
        </div>
      </section>
      <section className="mt-shell mt-block" id="funcionalidades">
        <div className="mt-caption">Funcionalidades</div>
        <h2>Do gasto diário aos planos da família.</h2>
        <div className="mt-features">{features.map(({icon:Icon,title,text})=><article key={title}><Icon size={29}/><h3>{title}</h3><p>{text}</p></article>)}</div>
      </section>
      <section id="como" className="mt-band">
        <div className="mt-shell mt-block mt-split">
          <div><div className="mt-caption">Como funciona</div><h2>Comece com a próxima despesa.</h2><div className="mt-devices"><Laptop/> Web <Smartphone/> Android 8+</div>
            <div className="mt-android"><DownloadApk/><small>9,4 MB · Android 8+</small></div></div>
          <ol>{[
            ['Crie o espaço da família', 'Escolha um nome de utilizador e uma palavra-passe. Adicione outros perfis se quiser partilhar os registos.'],
            ['Anote o que pagou', 'Por exemplo, registe 350 MT em alimentação depois de uma ida ao mercado.'],
            ['Consulte o resumo do mês', 'Veja quanto gastou em cada categoria e compare os valores com o orçamento que definiu.']
          ].map(([title,text],i)=><li key={title}><span>{i+1}</span><div><h3>{title}</h3><p>{text}</p></div></li>)}</ol>
        </div>
      </section>
      <section id="duvidas" className="mt-shell mt-block mt-split">
        <div><div className="mt-caption">Dúvidas frequentes</div><h2>Antes de começar</h2></div>
        <div>{questions.map(([title,text])=><details key={title}><summary>{title}<Plus size={21}/></summary><p>{text}</p></details>)}</div>
      </section>
      <section className="mt-shell mt-end">
        <div><h2>Organize as contas em família.</h2><p><Check size={17}/> Cada pessoa entra com o seu perfil</p></div>
        <Link className="mt-primary" to="/criar-familia">Criar família <ArrowRight size={19}/></Link>
      </section>
    </main>
    <footer className="mt-shell"><Brand/><Link to="/login">Entrar na minha conta <ArrowRight size={16}/></Link></footer>
  </div>;
}
