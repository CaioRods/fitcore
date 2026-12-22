<div align="center">

<img width="100%" src="https://capsule-render.vercel.app/api?type=waving&height=200&color=0:050608,35:17191D,70:454A52,100:9EA4AD&text=FitCore&fontColor=FFFFFF&fontSize=60&fontAlignY=38&desc=Plataforma%20de%20gest%C3%A3o%20de%20academias&descAlignY=58&descSize=18" alt="FitCore">

<img src="apps/mobile/assets/icon.png" width="96" alt="Ícone do FitCore">

### SaaS completo para academias: painel, app do aluno e controle de catraca que funciona até sem internet

<p>
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React">
  <img src="https://img.shields.io/badge/Expo-000020?style=for-the-badge&logo=expo&logoColor=white" alt="Expo">
  <img src="https://img.shields.io/badge/Electron-47848F?style=for-the-badge&logo=electron&logoColor=white" alt="Electron">
  <img src="https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Tailwind-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS">
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest">
</p>

<a href="#-sobre">Sobre</a> •
<a href="#-destaques">Destaques</a> •
<a href="#%EF%B8%8F-arquitetura">Arquitetura</a> •
<a href="#-como-rodar">Como rodar</a> •
<a href="docs/DETALHES.md">Documentação completa</a>

</div>

---

## 📌 Sobre

O **FitCore** é uma plataforma de gestão de academias: o dono gerencia alunos, contratos, cobranças e treinos; o aluno acompanha a própria evolução no celular; e um agente instalado no PC da recepção conversa direto com a catraca.

A peça central é o **agente da catraca**. A catraca fica na rede da academia e o backend fica na nuvem. Se o acesso dependesse da internet, uma queda fecharia a academia. Por isso o agente **decide sozinho quando a conexão cai**, guarda os eventos numa fila e sincroniza depois, sem perder nenhum giro.

<!-- 📸 Coloque aqui um print do painel e do app: ![Painel](docs/print-painel.png) -->

## ✨ Destaques

| | |
|---|---|
| 🏢 **Multi-academia** | Cada academia é um tenant isolado, com unidades, papéis e permissões por unidade ou por aluno |
| 🔒 **Segurança testada no banco** | RLS em todas as tabelas, e testes em SQL que tentam ler o dinheiro de uma academia concorrente e precisam falhar |
| 🚪 **Catraca offline-first** | Decisão local quando a nuvem cai, fila que não perde evento, deduplicação de giros e saída que nunca é barrada |
| 💳 **Financeiro auditável** | Livro de pagamentos *append-only*: um `UPDATE` é recusado pelo próprio banco |
| 📱 **App do aluno** | Check-in, treinos, score e ranking, com a identidade visual de cada academia |
| 🧪 **Demonstração sem hardware** | Driver virtual de catraca: o sistema inteiro roda num notebook, ponta a ponta |
| ⚙️ **CI** | GitHub Actions sobe um Postgres 16, aplica as migrations e roda os testes a cada PR |

## 🏗️ Arquitetura

```
fitcore/
├── apps/
│   ├── panel/     → painel da academia (React + Vite + Tailwind)
│   ├── mobile/    → app do aluno e do treinador (Expo + React Native)
│   ├── agent/     → agente da catraca (Node + SQLite embutido)
│   ├── desktop/   → FitCore para PC: painel + agente num instalador só (Electron)
│   └── cloud/     → serviços de nuvem
├── packages/
│   └── core/      → regras de negócio puras e testadas (dinheiro e acesso)
└── supabase/
    ├── migrations/ → 13 migrations: tenancy, permissões, cobrança, acesso, treino, saúde, auditoria, RLS
    ├── functions/  → Edge Functions do agente (sync, eventos, heartbeat)
    └── tests/      → testes de isolamento entre academias e cobertura de RLS
```

```
 Catraca (LAN) ◄──► Agente no PC da recepção ──fila + sync──► Supabase (Postgres + Edge Functions)
                    (decide sozinho se a nuvem cair)                 ▲
                                                                     ├── Painel web (dono e recepção)
                                                                     └── App mobile (aluno e treinador)
```

## 🚀 Como rodar

**Banco de dados** (sem Docker, usando o Postgres da máquina):

```bash
./scripts/db.sh reset   # cria o cluster, recria o banco e aplica as migrations
./scripts/db.sh test    # roda os testes do banco
```

Ou, com a CLI do Supabase: `supabase db reset`.

**Agente da catraca:**

```bash
npm --prefix apps/agent test            # testes do agente
npm --prefix apps/agent run rehearsal   # ensaio ponta a ponta com catraca virtual
```

**Painel e app para PC:**

```bash
npm --prefix apps/panel run dev
npm --prefix apps/desktop run dev
```

📖 Modelo de dados, decisões de design, regras do painel e permissões estão em **[docs/DETALHES.md](docs/DETALHES.md)**.

---

<div align="center">

### 👨‍💻 Autor

**Desenvolvido por [Caio Victor Rodrigues](https://github.com/CaioRods)**
<br>
Estudante de Sistemas de Informação e ADS · CRdevs

<a href="https://github.com/CaioRods"><img src="https://img.shields.io/badge/GitHub-CaioRods-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub de Caio Rodrigues"></a>

<img width="100%" src="https://capsule-render.vercel.app/api?type=waving&height=100&section=footer&color=0:050608,35:17191D,70:454A52,100:9EA4AD" alt="">

</div>
