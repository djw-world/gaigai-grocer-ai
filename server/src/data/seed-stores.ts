import type { StoreTag } from '@sg-grocer/shared';

export interface SeedStore {
  id: string;
  chain_name: string;
  branch_name: string;
  store_tag: StoreTag;
  lat: number;
  lng: number;
  address: string;
  postal_code: string | null;
  source: string;
}

export const SEED_STORES: SeedStore[] = [
  // --- General Supermarkets: FairPrice / Finest / Xtra (18) ---
  { id: 'store_fp_orchard_313', chain_name: 'FairPrice', branch_name: 'FairPrice Finest TripleOne Somerset', store_tag: 'general_supermarket', lat: 1.3002, lng: 103.8373, address: '111 Somerset Rd, #01-11', postal_code: '238164', source: 'seed' },
  { id: 'store_fp_tampines_mall', chain_name: 'FairPrice', branch_name: 'FairPrice Tampines Mall', store_tag: 'general_supermarket', lat: 1.3524, lng: 103.9447, address: '4 Tampines Central 5, #B1-12', postal_code: '529510', source: 'seed' },
  { id: 'store_fp_tpy_hub', chain_name: 'FairPrice', branch_name: 'FairPrice Finest Toa Payoh Hub', store_tag: 'general_supermarket', lat: 1.3324, lng: 103.8482, address: '500 Lor 6 Toa Payoh, #B1-32', postal_code: '310500', source: 'seed' },
  { id: 'store_fp_bishan_j8', chain_name: 'FairPrice', branch_name: 'FairPrice Finest Junction 8', store_tag: 'general_supermarket', lat: 1.3506, lng: 103.8485, address: '9 Bishan Pl, #B1-01', postal_code: '579837', source: 'seed' },
  { id: 'store_fp_amk_hub', chain_name: 'FairPrice', branch_name: 'FairPrice Xtra AMK Hub', store_tag: 'general_supermarket', lat: 1.3693, lng: 103.8485, address: '53 Ang Mo Kio Ave 3, #B2-26', postal_code: '569933', source: 'seed' },
  { id: 'store_fp_nex', chain_name: 'FairPrice', branch_name: 'FairPrice Xtra NEX', store_tag: 'general_supermarket', lat: 1.3508, lng: 103.8726, address: '23 Serangoon Central, #03-42', postal_code: '556083', source: 'seed' },
  { id: 'store_fp_jem', chain_name: 'FairPrice', branch_name: 'FairPrice Xtra JEM', store_tag: 'general_supermarket', lat: 1.3331, lng: 103.7436, address: '50 Jurong Gateway Rd, #B1-21', postal_code: '608549', source: 'seed' },
  { id: 'store_fp_vivo', chain_name: 'FairPrice', branch_name: 'FairPrice Xtra VivoCity', store_tag: 'general_supermarket', lat: 1.2644, lng: 103.8223, address: '1 HarbourFront Walk, #B2-23', postal_code: '098585', source: 'seed' },
  { id: 'store_fp_bedok_mall', chain_name: 'FairPrice', branch_name: 'FairPrice Finest Bedok Mall', store_tag: 'general_supermarket', lat: 1.3247, lng: 103.9293, address: '311 New Upper Changi Rd, #B2-60', postal_code: '467360', source: 'seed' },
  { id: 'store_fp_clementi', chain_name: 'FairPrice', branch_name: 'FairPrice Finest Clementi Mall', store_tag: 'general_supermarket', lat: 1.3150, lng: 103.7643, address: '3155 Commonwealth Ave W, #B1-12', postal_code: '129588', source: 'seed' },
  { id: 'store_fp_plq', chain_name: 'FairPrice', branch_name: 'FairPrice Finest Paya Lebar Quarter', store_tag: 'general_supermarket', lat: 1.3175, lng: 103.8928, address: '10 Paya Lebar Rd, #B2-09', postal_code: '409057', source: 'seed' },
  { id: 'store_fp_causeway', chain_name: 'FairPrice', branch_name: 'FairPrice Finest Causeway Point', store_tag: 'general_supermarket', lat: 1.4360, lng: 103.7860, address: '1 Woodlands Sq, #B1-31', postal_code: '738099', source: 'seed' },
  { id: 'store_fp_waterway', chain_name: 'FairPrice', branch_name: 'FairPrice Finest Waterway Point', store_tag: 'general_supermarket', lat: 1.4067, lng: 103.9022, address: '83 Punggol Central, #B2-32', postal_code: '828761', source: 'seed' },
  { id: 'store_fp_northpoint', chain_name: 'FairPrice', branch_name: 'FairPrice Northpoint City', store_tag: 'general_supermarket', lat: 1.4294, lng: 103.8358, address: '930 Yishun Ave 2, #B2-01', postal_code: '769098', source: 'seed' },
  { id: 'store_fp_hougang_mall', chain_name: 'FairPrice', branch_name: 'FairPrice Hougang Mall', store_tag: 'general_supermarket', lat: 1.3725, lng: 103.8938, address: '90 Hougang Ave 10, #B1-14', postal_code: '538766', source: 'seed' },
  { id: 'store_fp_whitesands', chain_name: 'FairPrice', branch_name: 'FairPrice White Sands', store_tag: 'general_supermarket', lat: 1.3724, lng: 103.9498, address: '1 Pasir Ris Central St 3, #B1-10', postal_code: '518457', source: 'seed' },
  { id: 'store_fp_jewel', chain_name: 'FairPrice', branch_name: 'FairPrice Finest Jewel Changi', store_tag: 'general_supermarket', lat: 1.3602, lng: 103.9898, address: '78 Airport Blvd, #B2-205', postal_code: '819666', source: 'seed' },
  { id: 'store_fp_tiong_bahru_plaza', chain_name: 'FairPrice', branch_name: 'FairPrice Finest Tiong Bahru Plaza', store_tag: 'general_supermarket', lat: 1.2864, lng: 103.8270, address: '302 Tiong Bahru Rd, #B1-114', postal_code: '168732', source: 'seed' },

  // --- General Supermarkets: Cold Storage / CS Fresh (6) ---
  { id: 'store_cs_plaza_sg', chain_name: 'Cold Storage', branch_name: 'CS Fresh Plaza Singapura', store_tag: 'general_supermarket', lat: 1.3007, lng: 103.8451, address: '68 Orchard Rd, #B2-15', postal_code: '238839', source: 'seed' },
  { id: 'store_cs_great_world', chain_name: 'Cold Storage', branch_name: 'CS Fresh Great World', store_tag: 'general_supermarket', lat: 1.2935, lng: 103.8318, address: '1 Kim Seng Promenade, #B1-139', postal_code: '237994', source: 'seed' },
  { id: 'store_cs_holland_v', chain_name: 'Cold Storage', branch_name: 'CS Fresh Holland Shopping Centre', store_tag: 'general_supermarket', lat: 1.3106, lng: 103.7959, address: '211 Holland Ave, #01-01', postal_code: '278967', source: 'seed' },
  { id: 'store_cs_novena', chain_name: 'Cold Storage', branch_name: 'Cold Storage Velocity@Novena', store_tag: 'general_supermarket', lat: 1.3201, lng: 103.8439, address: '238 Thomson Rd, #01-19', postal_code: '307683', source: 'seed' },
  { id: 'store_cs_parkway', chain_name: 'Cold Storage', branch_name: 'CS Fresh Parkway Parade', store_tag: 'general_supermarket', lat: 1.3014, lng: 103.9052, address: '80 Marine Parade Rd, #B1-84', postal_code: '449269', source: 'seed' },
  { id: 'store_cs_compass_one', chain_name: 'Cold Storage', branch_name: 'Cold Storage Compass One', store_tag: 'general_supermarket', lat: 1.3924, lng: 103.8954, address: '1 Sengkang Sq, #B1-25', postal_code: '545078', source: 'seed' },

  // --- General Supermarkets: Sheng Siong & Giant (14) ---
  { id: 'store_ss_kinex', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong KINEX Mall', store_tag: 'general_supermarket', lat: 1.3147, lng: 103.8950, address: '11 Tanjong Katong Rd, #B1-36 KINEX', postal_code: '437157', source: 'seed' },
  { id: 'store_ss_aljunied_118', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Aljunied Ave 2', store_tag: 'general_supermarket', lat: 1.3204, lng: 103.8866, address: '118 Aljunied Ave 2, #01-100', postal_code: '380118', source: 'seed' },
  { id: 'store_ss_bedok_209', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Bedok Central 209', store_tag: 'general_supermarket', lat: 1.3264, lng: 103.9304, address: '209 New Upper Changi Rd, #01-631', postal_code: '460209', source: 'seed' },
  { id: 'store_ss_tampines_506', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Tampines Central 506', store_tag: 'general_supermarket', lat: 1.3558, lng: 103.9449, address: '506 Tampines Central 1, #01-361', postal_code: '520506', source: 'seed' },
  { id: 'store_ss_amk_122', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Ang Mo Kio 122', store_tag: 'general_supermarket', lat: 1.3701, lng: 103.8435, address: '122 Ang Mo Kio Ave 3, #01-1753', postal_code: '560122', source: 'seed' },
  { id: 'store_ss_bishan_512', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Bishan 512', store_tag: 'general_supermarket', lat: 1.3489, lng: 103.8507, address: '512 Bishan St 13, #01-524', postal_code: '570512', source: 'seed' },
  { id: 'store_ss_chinatown', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Chin Swee 52', store_tag: 'general_supermarket', lat: 1.2874, lng: 103.8415, address: '52 Chin Swee Rd, #01-25', postal_code: '160052', source: 'seed' },
  { id: 'store_ss_clementi_420', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Clementi Ave 1', store_tag: 'general_supermarket', lat: 1.3106, lng: 103.7676, address: '420A Clementi Ave 1, #01-01', postal_code: '121420', source: 'seed' },
  { id: 'store_ss_jurong_west', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Jurong West 544', store_tag: 'general_supermarket', lat: 1.3510, lng: 103.7190, address: '544 Jurong West St 42', postal_code: '640544', source: 'seed' },
  { id: 'store_ss_punggol_301', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Punggol Central 301', store_tag: 'general_supermarket', lat: 1.4027, lng: 103.9059, address: '301 Punggol Central, #01-01', postal_code: '820301', source: 'seed' },
  { id: 'store_ss_woodlands_301', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Woodlands 301', store_tag: 'general_supermarket', lat: 1.4307, lng: 103.7736, address: '301 Woodlands St 31, #01-217', postal_code: '730301', source: 'seed' },
  { id: 'store_ss_bukit_batok_292', chain_name: 'Sheng Siong', branch_name: 'Sheng Siong Bukit Batok 292', store_tag: 'general_supermarket', lat: 1.3465, lng: 103.7585, address: '292 Bukit Batok East Ave 6, #01-02', postal_code: '650292', source: 'seed' },
  { id: 'store_giant_tampines', chain_name: 'Giant', branch_name: 'Giant Hypermarket Tampines', store_tag: 'general_supermarket', lat: 1.3728, lng: 103.9324, address: '21 Tampines North Dr 2', postal_code: '528765', source: 'seed' },
  { id: 'store_giant_imm', chain_name: 'Giant', branch_name: 'Giant Hypermarket IMM', store_tag: 'general_supermarket', lat: 1.3348, lng: 103.7468, address: '2 Jurong East St 21, #01-100', postal_code: '609601', source: 'seed' },

  // --- Specialty Baking & Health: RedMan by Phoon Huat & Scoop Wholefoods (10) ---
  { id: 'store_redman_star_vista', chain_name: 'RedMan by Phoon Huat', branch_name: 'RedMan The Star Vista', store_tag: 'specialty_baking_health', lat: 1.3069, lng: 103.7885, address: '1 Vista Exchange Green, #B1-14', postal_code: '138617', source: 'seed' },
  { id: 'store_redman_bedok', chain_name: 'RedMan by Phoon Huat', branch_name: 'RedMan Heartbeat@Bedok', store_tag: 'specialty_baking_health', lat: 1.3268, lng: 103.9319, address: '11 Bedok North St 1, #01-09', postal_code: '469662', source: 'seed' },
  { id: 'store_redman_tampines', chain_name: 'RedMan by Phoon Huat', branch_name: 'RedMan Our Tampines Hub', store_tag: 'specialty_baking_health', lat: 1.3529, lng: 103.9403, address: '1 Tampines Walk, #B1-39', postal_code: '528523', source: 'seed' },
  { id: 'store_redman_serangoon', chain_name: 'RedMan by Phoon Huat', branch_name: 'RedMan Serangoon Central', store_tag: 'specialty_baking_health', lat: 1.3502, lng: 103.8732, address: '263 Serangoon Central Dr, #01-49', postal_code: '550263', source: 'seed' },
  { id: 'store_redman_westgate', chain_name: 'RedMan by Phoon Huat', branch_name: 'RedMan Westgate', store_tag: 'specialty_baking_health', lat: 1.3342, lng: 103.7427, address: '3 Gateway Dr, #B1-24', postal_code: '608532', source: 'seed' },
  { id: 'store_redman_northpoint', chain_name: 'RedMan by Phoon Huat', branch_name: 'RedMan Northpoint City', store_tag: 'specialty_baking_health', lat: 1.4289, lng: 103.8364, address: '1 Northpoint Dr, #B1-147', postal_code: '768019', source: 'seed' },
  { id: 'store_scoop_tanglin', chain_name: 'Scoop Wholefoods', branch_name: 'Scoop Wholefoods Tanglin Mall', store_tag: 'specialty_baking_health', lat: 1.3049, lng: 103.8238, address: '163 Tanglin Rd, #02-17', postal_code: '247933', source: 'seed' },
  { id: 'store_scoop_great_world', chain_name: 'Scoop Wholefoods', branch_name: 'Scoop Wholefoods Great World', store_tag: 'specialty_baking_health', lat: 1.2934, lng: 103.8321, address: '1 Kim Seng Promenade, #01-148', postal_code: '237994', source: 'seed' },
  { id: 'store_scoop_plq', chain_name: 'Scoop Wholefoods', branch_name: 'Scoop Wholefoods Paya Lebar Quarter', store_tag: 'specialty_baking_health', lat: 1.3176, lng: 103.8926, address: '10 Paya Lebar Rd, #B1-12', postal_code: '409057', source: 'seed' },
  { id: 'store_scoop_parkway', chain_name: 'Scoop Wholefoods', branch_name: 'Scoop Wholefoods Parkway Parade', store_tag: 'specialty_baking_health', lat: 1.3016, lng: 103.9055, address: '80 Marine Parade Rd, #01-18', postal_code: '449269', source: 'seed' },

  // --- Japanese & Asian: Don Don Donki & Meidi-Ya (9) ---
  { id: 'store_donki_orchard', chain_name: 'Don Don Donki', branch_name: 'DON DON DONKI Orchard Central', store_tag: 'japanese_asian', lat: 1.3008, lng: 103.8396, address: '181 Orchard Rd, #B2-01', postal_code: '238896', source: 'seed' },
  { id: 'store_donki_100am', chain_name: 'Don Don Donki', branch_name: 'DON DON DONKI 100 AM', store_tag: 'japanese_asian', lat: 1.2747, lng: 103.8435, address: '100 Tras St, #02-01', postal_code: '079027', source: 'seed' },
  { id: 'store_donki_plq', chain_name: 'Don Don Donki', branch_name: 'DON DON DONKI Paya Lebar Quarter', store_tag: 'japanese_asian', lat: 1.3175, lng: 103.8928, address: '10 Paya Lebar Rd, #04-11 PLQ Mall', postal_code: '409057', source: 'seed' },
  { id: 'store_donki_suntec', chain_name: 'Don Don Donki', branch_name: 'DON DON DONKI Suntec City', store_tag: 'japanese_asian', lat: 1.2953, lng: 103.8592, address: '3 Temasek Blvd, #02-379 Suntec City', postal_code: '038983', source: 'seed' },
  { id: 'store_donki_jem', chain_name: 'Don Don Donki', branch_name: 'DON DON DONKI JEM', store_tag: 'japanese_asian', lat: 1.3332, lng: 103.7434, address: '50 Jurong Gateway Rd, #02-24', postal_code: '608549', source: 'seed' },
  { id: 'store_donki_city_square', chain_name: 'Don Don Donki', branch_name: 'DON DON DONKI City Square Mall', store_tag: 'japanese_asian', lat: 1.3114, lng: 103.8566, address: '180 Kitchener Rd, #B2-05', postal_code: '208539', source: 'seed' },
  { id: 'store_donki_downtown_east', chain_name: 'Don Don Donki', branch_name: 'DON DON DONKI Downtown East', store_tag: 'japanese_asian', lat: 1.3765, lng: 103.9553, address: '1 Pasir Ris Cl, #01-339', postal_code: '519599', source: 'seed' },
  { id: 'store_meidiya_millenia', chain_name: 'Meidi-Ya', branch_name: 'Meidi-Ya Millenia Walk', store_tag: 'japanese_asian', lat: 1.2927, lng: 103.8594, address: '9 Raffles Blvd, #01-51', postal_code: '039596', source: 'seed' },
  { id: 'store_meidiya_great_world', chain_name: 'Meidi-Ya', branch_name: 'Meidi-Ya Great World', store_tag: 'japanese_asian', lat: 1.2932, lng: 103.8316, address: '1 Kim Seng Promenade, #B2-111', postal_code: '237994', source: 'seed' },

  // --- NEA Wet Markets (9) ---
  { id: 'store_wet_tiongbahru', chain_name: 'NEA Wet Market', branch_name: 'Tiong Bahru Market', store_tag: 'wet_market', lat: 1.2852, lng: 103.8324, address: '30 Seng Poh Rd', postal_code: '168898', source: 'seed' },
  { id: 'store_wet_tekka', chain_name: 'NEA Wet Market', branch_name: 'Tekka Centre Wet Market', store_tag: 'wet_market', lat: 1.3061, lng: 103.8507, address: '665 Buffalo Rd', postal_code: '210665', source: 'seed' },
  { id: 'store_wet_tpy_lor4', chain_name: 'NEA Wet Market', branch_name: 'Toa Payoh Lorong 4 Market', store_tag: 'wet_market', lat: 1.3346, lng: 103.8515, address: '93 Lor 4 Toa Payoh', postal_code: '310093', source: 'seed' },
  { id: 'store_wet_tampines_round', chain_name: 'NEA Wet Market', branch_name: 'Tampines Round Market', store_tag: 'wet_market', lat: 1.3457, lng: 103.9447, address: '137 Tampines St 11', postal_code: '521137', source: 'seed' },
  { id: 'store_wet_geylang_serai', chain_name: 'NEA Wet Market', branch_name: 'Geylang Serai Market', store_tag: 'wet_market', lat: 1.3167, lng: 103.8982, address: '1 Geylang Serai', postal_code: '402001', source: 'seed' },
  { id: 'store_wet_haig_road', chain_name: 'NEA Wet Market', branch_name: 'Haig Road Market & Food Centre', store_tag: 'wet_market', lat: 1.3150, lng: 103.8955, address: '14 Haig Rd', postal_code: '430014', source: 'seed' },
  { id: 'store_wet_bedok_216', chain_name: 'NEA Wet Market', branch_name: 'Bedok 216 Market & Food Centre', store_tag: 'wet_market', lat: 1.3270, lng: 103.9333, address: '216 Bedok North St 1', postal_code: '460216', source: 'seed' },
  { id: 'store_wet_ghim_moh', chain_name: 'NEA Wet Market', branch_name: 'Ghim Moh Market', store_tag: 'wet_market', lat: 1.3110, lng: 103.7883, address: '20 Ghim Moh Rd', postal_code: '270020', source: 'seed' },
  { id: 'store_wet_chong_pang', chain_name: 'NEA Wet Market', branch_name: 'Chong Pang Market', store_tag: 'wet_market', lat: 1.4316, lng: 103.8280, address: '104 Yishun Ring Rd', postal_code: '760104', source: 'seed' },
];
