# Fixed, reproducible song sample from Jam-ALT (jamendolyrics/jam-alt).
# English: first song per genre in subsets/en/metadata.jsonl order (9 genres) + Cortez "Feel (Stripped)" (sparse acoustic pop).
EN = [
    "HILA_-_Give_Me_the_Same",            # Pop
    "Kinematic_-_Peyote",                 # Rock
    "The.madpix.project_-_One_Way_Street",# Electronic
    "Wordsmith_-_The_Statement",          # Hip-Hop
    "Lower_Loveday_-_Is_It_Right_",       # Indie
    "Ridgway_-_Fire_Inside",              # Reggae
    "Slingshot_Miracle_-_Whistler",       # Blues
    "The_Rinn_-_Voices__2017_Version_",   # Metal
    "Rxbyn_-_Bad_Side",                   # RNB
    "Cortez_-_Feel__Stripped_",           # Pop (stripped)
]
# Spanish (proxy for Portuguese): first song per genre for Pop, Indie, Rock, Folk.
ES = [
    "Baila_-_Alfonso_Lugo",               # Pop
    "Besando_Sapos_-_Dream_Tabu",         # Indie
    "10._Disparan_-_criatura",            # Rock
    "Esencia_-_NandoMalo_",               # Folk
]
LANG = {**{s: "en" for s in EN}, **{s: "es" for s in ES}}
# 5-song subset (every other English song) used for the slowest runs.
SUB5 = EN[0::2]
