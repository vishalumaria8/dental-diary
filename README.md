# Dental diary

Appointments and revenue for one clinic. The page runs on GitHub Pages; records are kept in Supabase behind a login.

## 1. Supabase
1. Create a project in the Mumbai region and save the database password somewhere safe.
2. SQL Editor: paste all of `setup.sql` and press Run.
3. Authentication > Users > Add user: create the dentist's email and password, with auto-confirm on.
4. Authentication > Sign In / Providers: turn off "Allow new users to sign up".
5. Copy the Project URL, and the publishable key from Settings > API Keys.

## 2. This folder
Open `config.js`, paste the URL and the publishable key, and save. Never use the secret key here.

## 3. GitHub Pages
1. Create a repository and upload every file in this folder.
2. Settings > Pages > Deploy from a branch > main, / (root) > Save.
3. Open https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/ after a minute or two.

## Good to know
- Everything in the repository is public. Never upload patient records or the downloaded Excel copies.
- Settings > "Download a copy for Excel" saves all bookings and payments. The free Supabase plan has no automatic backups, so do this every week.
- Free Supabase projects pause after a week without use. Resume from the Supabase dashboard.
