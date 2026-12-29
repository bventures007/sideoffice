> **Draft. Not reviewed by a lawyer and not in force.** The operator is the company named in `src/legal.ts`; its name and address go
> where `bventures capital GmbH` stands.

# Contributing to SideOffice

## Reports and ideas

Open an issue. Say what you did, what you expected and what happened, and which version you run. Leave out personal data, keys and
anything from your journal. Report a security problem privately, not in an issue: `info@bventures.eu`.

## Code

1. Open an issue first for anything larger than a small fix, so nobody works in vain.
2. Read `CLAUDE.md` and the rules it names for the area you change.
3. Before the pull request: `pnpm typecheck`, `pnpm lint`, `pnpm test`. A new function of the business layer comes with a test.
4. Code, comments and commits are in English. Texts people see go into the translation files, in English and German.
5. Name what you took from elsewhere, with its licence. It must be compatible with the AGPL-3.0.
6. Agree to the contributor agreement below. Without it a pull request cannot be taken in.

## Why an agreement

SideOffice is under the AGPL-3.0. The operator also runs it as a hosted service and puts a phone app into the app stores, whose terms may
not fit the AGPL. For that the operator needs the right to use contributions outside the AGPL too. You keep your
rights in your work, and what is published here under the AGPL stays available under it.

## Contributor agreement (draft, version 0.1)

Between you and `bventures capital GmbH` ("the operator"), for every contribution you make to this project.

1. **Contribution** means any work, such as code, text or pictures, that you hand in to this project on purpose, for example in a pull request.
2. **You keep your rights.** This agreement transfers no copyright. You may use your contribution elsewhere as you like.
3. **Copyright licence.** You give the operator a worldwide, free, non-exclusive, permanent and irrevocable licence to use, copy, change,
   publish and pass on your contribution, in every way of use known today or later, and to give others such rights, **under the
   AGPL-3.0 and under other licences, including commercial ones**.
4. **Patents.** You give the operator, and everyone who gets the project, a worldwide, free, non-exclusive and permanent licence to those of your
   patents that your contribution, alone or together with the project, would otherwise infringe. It ends for anyone who sues over
   patents because of the project.
5. **What the operator promises.** If the operator publishes your contribution, it is made available under the AGPL-3.0 as part of this project,
   whatever other licences are given as well.
6. **What you confirm.** The contribution is your own work, or you have the right to hand it in on these terms and have named the parts that come from others.
   If your employer has rights in your work, it has agreed.
7. **No duty and no guarantee.** The operator need not take in a contribution. You owe no support, and you hand it in as it is, except where the
   law does not allow liability to be excluded.
8. **Your data.** The operator keeps your name, your account name and the time you agreed, as proof of this agreement. Names in commits are public.
9. **Law.** `[APPLICABLE LAW AND COURT]`

**How to agree:** write in your first pull request: "I have read the contributor agreement, version `0.1`, and agree to it." For a
company, someone who may sign for it agrees and names the people it covers.

### For the lawyer

- Does a sentence in a pull request suffice for rights this wide, also under German law (purpose of transfer, ways of use not yet known)?
- Moral rights, remuneration, contributors who are minors or consumers, and points 5 and 7 under the law on standard terms.
- Point 8: legal basis and how long the proof is kept.
- Contributions written with the help of an AI, in which no copyright may exist.
