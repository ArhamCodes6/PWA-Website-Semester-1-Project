/**
 * Locally maintained curated dataset with realistic UAE/GCC retailers,
 * varied deal truths (genuine 90-day lows, good values, fair prices, and inflated-discount traps),
 * and local vector artwork paths so Airplane Mode renders crisp visuals with zero external failures.
 */
const SAMPLE_PRODUCTS = [
  {
    slug: 'sony-wh-1000xm5-headphones',
    name: 'Sony WH-1000XM5 Wireless ANC Headphones',
    brand: 'Sony',
    category: 'Audio',
    description:
      'Flagship over-ear noise cancelling headphones with dual-processor ANC, 30-hour battery life, multipoint Bluetooth, and studio-tuned 30mm drivers.',
    imageUrl: '/images/products/sony-wh-1000xm5-headphones.svg',
    fallbackIcon: 'audio',
    specs: ['30h battery', '8-mic ANC', 'Multipoint BT 5.2', 'USB-C fast charge'],
    popularity: 98,
    rating: 4.8,
    pattern: 'genuine-low',
    retailers: [
      {
        retailer: 'Noon',
        price: 949,
        originalPrice: 1399,
        inStock: true,
        shippingNote: 'Express tomorrow',
        url: 'https://www.noon.com/uae-en/search/?q=Sony%20WH-1000XM5'
      },
      {
        retailer: 'Amazon.ae',
        price: 989,
        originalPrice: 1399,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=Sony+WH-1000XM5'
      },
      {
        retailer: 'Sharaf DG',
        price: 1099,
        originalPrice: 1399,
        inStock: true,
        shippingNote: 'Store pickup today',
        url: 'https://uae.sharafdg.com/?q=Sony%20WH-1000XM5'
      },
      {
        retailer: 'Virgin Megastore',
        price: 1149,
        originalPrice: 1399,
        inStock: true,
        shippingNote: 'Free over AED 200',
        url: 'https://www.virginmegastore.ae/en/search/?text=Sony+WH-1000XM5'
      }
    ]
  },
  {
    slug: 'apple-airpods-pro-2-usbc',
    name: 'Apple AirPods Pro (2nd Gen, USB-C)',
    brand: 'Apple',
    category: 'Audio',
    description:
      'Active Noise Cancellation earbuds powered by the H2 chip with Adaptive Audio, MagSafe USB-C charging case, and precision Find My speaker.',
    imageUrl: '/images/products/apple-airpods-pro-2-usbc.svg',
    fallbackIcon: 'audio',
    specs: ['H2 chip', 'Adaptive Audio', 'MagSafe USB-C', 'IP54 dust & sweat'],
    popularity: 96,
    rating: 4.9,
    pattern: 'genuine-low',
    retailers: [
      {
        retailer: 'Amazon.ae',
        price: 729,
        originalPrice: 949,
        inStock: true,
        shippingNote: 'Free same-day Prime',
        url: 'https://www.amazon.ae/s?k=AirPods+Pro+2+USB-C'
      },
      {
        retailer: 'Noon',
        price: 749,
        originalPrice: 949,
        inStock: true,
        shippingNote: 'Express delivery',
        url: 'https://www.noon.com/uae-en/search/?q=AirPods%20Pro%202'
      },
      {
        retailer: 'Jumbo',
        price: 819,
        originalPrice: 949,
        inStock: true,
        shippingNote: 'Official UAE warranty',
        url: 'https://www.jumbo.ae/search?q=AirPods+Pro+2'
      },
      {
        retailer: 'Carrefour UAE',
        price: 839,
        originalPrice: 949,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.carrefouruae.com/mafuae/en/v4/search?keyword=AirPods+Pro+2'
      }
    ]
  },
  {
    slug: 'samsung-galaxy-s25-256gb',
    name: 'Samsung Galaxy S25 5G (256GB)',
    brand: 'Samsung',
    category: 'Phones',
    description:
      'Compact flagship Android smartphone with 6.2-inch 120Hz Dynamic AMOLED 2X display, Snapdragon 8 Elite processor, and triple pro-grade cameras.',
    imageUrl: '/images/products/samsung-galaxy-s25-256gb.svg',
    fallbackIcon: 'phone',
    specs: ['6.2" 120Hz AMOLED', '256GB / 12GB RAM', '50MP OIS triple cam', 'IP68'],
    popularity: 94,
    rating: 4.7,
    pattern: 'seasonal-dip',
    retailers: [
      {
        retailer: 'Noon',
        price: 2649,
        originalPrice: 3199,
        inStock: true,
        shippingNote: 'Express UAE stock',
        url: 'https://www.noon.com/uae-en/search/?q=Samsung%20Galaxy%20S25%20256GB'
      },
      {
        retailer: 'Amazon.ae',
        price: 2699,
        originalPrice: 3199,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=Samsung+Galaxy+S25+256GB'
      },
      {
        retailer: 'Sharaf DG',
        price: 2899,
        originalPrice: 3199,
        inStock: true,
        shippingNote: '2-year warranty option',
        url: 'https://uae.sharafdg.com/?q=Samsung%20Galaxy%20S25'
      },
      {
        retailer: 'Jumbo',
        price: 2949,
        originalPrice: 3199,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.jumbo.ae/search?q=Galaxy+S25'
      }
    ]
  },
  {
    slug: 'iphone-16-pro-256gb',
    name: 'Apple iPhone 16 Pro (256GB, Natural Titanium)',
    brand: 'Apple',
    category: 'Phones',
    description:
      'Grade 5 titanium design with 6.3-inch Super Retina XDR ProMotion display, A18 Pro chip, 48MP Fusion camera, and 4K 120fps Dolby Vision.',
    imageUrl: '/images/products/iphone-16-pro-256gb.svg',
    fallbackIcon: 'phone',
    specs: ['6.3" ProMotion', 'A18 Pro chip', '256GB storage', '5x optical zoom'],
    popularity: 99,
    rating: 4.9,
    pattern: 'inflated-trap',
    retailers: [
      {
        retailer: 'Amazon.ae',
        price: 4299,
        originalPrice: 5199,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=iPhone+16+Pro+256GB'
      },
      {
        retailer: 'Noon',
        price: 4349,
        originalPrice: 5199,
        inStock: true,
        shippingNote: 'Express delivery',
        url: 'https://www.noon.com/uae-en/search/?q=iPhone%2016%20Pro%20256GB'
      },
      {
        retailer: 'Sharaf DG',
        price: 4499,
        originalPrice: 5199,
        inStock: true,
        shippingNote: 'Official TRA version',
        url: 'https://uae.sharafdg.com/?q=iPhone%2016%20Pro'
      },
      {
        retailer: 'Virgin Megastore',
        price: 4549,
        originalPrice: 5199,
        inStock: true,
        shippingNote: 'Store pickup available',
        url: 'https://www.virginmegastore.ae/en/search/?text=iPhone+16+Pro'
      }
    ]
  },
  {
    slug: 'macbook-air-m3-13-16gb',
    name: 'Apple MacBook Air 13" M3 (16GB / 512GB)',
    brand: 'Apple',
    category: 'Laptops',
    description:
      'Fanless ultralight laptop with Apple M3 8-core CPU, 16GB unified memory, Liquid Retina display, MagSafe 3, and up to 18 hours battery.',
    imageUrl: '/images/products/macbook-air-m3-13-16gb.svg',
    fallbackIcon: 'laptop',
    specs: ['Apple M3', '16GB RAM / 512GB SSD', '13.6" Liquid Retina', '1.24 kg'],
    popularity: 95,
    rating: 4.9,
    pattern: 'genuine-low',
    retailers: [
      {
        retailer: 'Amazon.ae',
        price: 3899,
        originalPrice: 4999,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=MacBook+Air+M3+16GB'
      },
      {
        retailer: 'Noon',
        price: 3979,
        originalPrice: 4999,
        inStock: true,
        shippingNote: 'Express shipping',
        url: 'https://www.noon.com/uae-en/search/?q=MacBook%20Air%20M3%2016GB'
      },
      {
        retailer: 'Sharaf DG',
        price: 4199,
        originalPrice: 4999,
        inStock: true,
        shippingNote: '0% installment eligible',
        url: 'https://uae.sharafdg.com/?q=MacBook%20Air%20M3'
      },
      {
        retailer: 'Jumbo',
        price: 4249,
        originalPrice: 4999,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.jumbo.ae/search?q=MacBook+Air+M3'
      }
    ]
  },
  {
    slug: 'lenovo-thinkpad-x1-carbon-g12',
    name: 'Lenovo ThinkPad X1 Carbon Gen 12 (Ultra 7, 16GB)',
    brand: 'Lenovo',
    category: 'Laptops',
    description:
      'Carbon-fiber business ultrabook weighing just 1.09 kg with Intel Core Ultra 7, 14-inch 2.8K OLED anti-glare panel, and Thunderbolt 4.',
    imageUrl: '/images/products/lenovo-thinkpad-x1-carbon-g12.svg',
    fallbackIcon: 'laptop',
    specs: ['Core Ultra 7', '16GB / 1TB NVMe', '14" 2.8K OLED', '1.09 kg'],
    popularity: 82,
    rating: 4.7,
    pattern: 'fair-price',
    retailers: [
      {
        retailer: 'Sharaf DG',
        price: 5499,
        originalPrice: 6199,
        inStock: true,
        shippingNote: 'Free 2-day delivery',
        url: 'https://uae.sharafdg.com/?q=ThinkPad%20X1%20Carbon'
      },
      {
        retailer: 'Amazon.ae',
        price: 5620,
        originalPrice: 6199,
        inStock: true,
        shippingNote: 'Free shipping',
        url: 'https://www.amazon.ae/s?k=ThinkPad+X1+Carbon+Gen+12'
      },
      {
        retailer: 'Jumbo',
        price: 5799,
        originalPrice: 6199,
        inStock: true,
        shippingNote: '3-year premier care',
        url: 'https://www.jumbo.ae/search?q=ThinkPad+X1+Carbon'
      }
    ]
  },
  {
    slug: 'dell-ultrasharp-27-4k-u2723qe',
    name: 'Dell UltraSharp 27" 4K USB-C Hub Monitor (U2723QE)',
    brand: 'Dell',
    category: 'Monitors',
    description:
      'IPS Black 4K UHD monitor delivering 2000:1 contrast, 98% DCI-P3 color accuracy, 90W USB-C power delivery, and built-in RJ45 Ethernet hub.',
    imageUrl: '/images/products/dell-ultrasharp-27-4k-u2723qe.svg',
    fallbackIcon: 'monitor',
    specs: ['27" 4K IPS Black', '90W USB-C PD', '98% DCI-P3', 'Height & pivot stand'],
    popularity: 89,
    rating: 4.8,
    pattern: 'genuine-low',
    retailers: [
      {
        retailer: 'Amazon.ae',
        price: 1649,
        originalPrice: 2299,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=Dell+U2723QE'
      },
      {
        retailer: 'Noon',
        price: 1749,
        originalPrice: 2299,
        inStock: true,
        shippingNote: 'Express delivery',
        url: 'https://www.noon.com/uae-en/search/?q=Dell%20U2723QE'
      },
      {
        retailer: 'Sharaf DG',
        price: 1899,
        originalPrice: 2299,
        inStock: true,
        shippingNote: 'Free UAE shipping',
        url: 'https://uae.sharafdg.com/?q=Dell%20UltraSharp%2027'
      }
    ]
  },
  {
    slug: 'lg-ultragear-27-qhd-180hz',
    name: 'LG UltraGear 27" QHD 180Hz Nano IPS Monitor',
    brand: 'LG',
    category: 'Monitors',
    description:
      'Fast 1ms GtG gaming and productivity monitor with 2560x1440 resolution, 180Hz refresh rate, G-Sync compatibility, and HDR400.',
    imageUrl: '/images/products/lg-ultragear-27-qhd-180hz.svg',
    fallbackIcon: 'monitor',
    specs: ['27" 1440p Nano IPS', '180Hz / 1ms', 'G-Sync & FreeSync', 'VESA HDR400'],
    popularity: 85,
    rating: 4.6,
    pattern: 'seasonal-dip',
    retailers: [
      {
        retailer: 'Noon',
        price: 899,
        originalPrice: 1249,
        inStock: true,
        shippingNote: 'Express tomorrow',
        url: 'https://www.noon.com/uae-en/search/?q=LG%20UltraGear%2027%20QHD'
      },
      {
        retailer: 'Amazon.ae',
        price: 939,
        originalPrice: 1249,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.amazon.ae/s?k=LG+UltraGear+27+QHD'
      },
      {
        retailer: 'Carrefour UAE',
        price: 999,
        originalPrice: 1249,
        inStock: true,
        shippingNote: 'Free scheduled delivery',
        url: 'https://www.carrefouruae.com/mafuae/en/v4/search?keyword=LG+UltraGear+27'
      }
    ]
  },
  {
    slug: 'garmin-forerunner-265-amoled',
    name: 'Garmin Forerunner 265 AMOLED GPS Watch',
    brand: 'Garmin',
    category: 'Wearables',
    description:
      'Lightweight triathlon & running watch with bright AMOLED touchscreen, dual-band multi-GNSS GPS, training readiness score, and 13-day battery.',
    imageUrl: '/images/products/garmin-forerunner-265-amoled.svg',
    fallbackIcon: 'watch',
    specs: ['1.3" AMOLED', 'Multi-band GPS', '13-day battery', 'HRV & sleep coach'],
    popularity: 88,
    rating: 4.8,
    pattern: 'genuine-low',
    retailers: [
      {
        retailer: 'Amazon.ae',
        price: 1349,
        originalPrice: 1849,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=Garmin+Forerunner+265'
      },
      {
        retailer: 'Virgin Megastore',
        price: 1479,
        originalPrice: 1849,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.virginmegastore.ae/en/search/?text=Garmin+Forerunner+265'
      },
      {
        retailer: 'Sharaf DG',
        price: 1529,
        originalPrice: 1849,
        inStock: true,
        shippingNote: 'Store pickup available',
        url: 'https://uae.sharafdg.com/?q=Garmin%20Forerunner%20265'
      }
    ]
  },
  {
    slug: 'apple-watch-series-10-46mm',
    name: 'Apple Watch Series 10 GPS (46mm Aluminium)',
    brand: 'Apple',
    category: 'Wearables',
    description:
      'Thinnest Apple Watch with wide-angle OLED display, sleep apnea notifications, fast charging to 80% in 30 minutes, and depth/water temperature sensors.',
    imageUrl: '/images/products/apple-watch-series-10-46mm.svg',
    fallbackIcon: 'watch',
    specs: ['46mm Wide-angle OLED', 'S10 SiP', 'Fast charge 30m', '50m water resistant'],
    popularity: 93,
    rating: 4.8,
    pattern: 'seasonal-dip',
    retailers: [
      {
        retailer: 'Noon',
        price: 1389,
        originalPrice: 1699,
        inStock: true,
        shippingNote: 'Express delivery',
        url: 'https://www.noon.com/uae-en/search/?q=Apple%20Watch%20Series%2010%2046mm'
      },
      {
        retailer: 'Amazon.ae',
        price: 1419,
        originalPrice: 1699,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=Apple+Watch+Series+10+46mm'
      },
      {
        retailer: 'Jumbo',
        price: 1549,
        originalPrice: 1699,
        inStock: true,
        shippingNote: 'Official warranty',
        url: 'https://www.jumbo.ae/search?q=Apple+Watch+Series+10'
      }
    ]
  },
  {
    slug: 'dyson-v12-detect-slim-absolute',
    name: 'Dyson V12 Detect Slim Absolute Cordless Vacuum',
    brand: 'Dyson',
    category: 'Home',
    description:
      'Lightweight cordless stick vacuum with Fluffy Optic illuminated cleaner head, piezo dust particle sensor, HEPA filtration, and 60-minute runtime.',
    imageUrl: '/images/products/dyson-v12-detect-slim-absolute.svg',
    fallbackIcon: 'home',
    specs: ['150 AW suction', 'Laser dust reveal', '60 min runtime', '2.2 kg slim body'],
    popularity: 91,
    rating: 4.7,
    pattern: 'genuine-low',
    retailers: [
      {
        retailer: 'Carrefour UAE',
        price: 1799,
        originalPrice: 2599,
        inStock: true,
        shippingNote: 'Free next-day delivery',
        url: 'https://www.carrefouruae.com/mafuae/en/v4/search?keyword=Dyson+V12+Detect+Slim'
      },
      {
        retailer: 'Amazon.ae',
        price: 1869,
        originalPrice: 2599,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=Dyson+V12+Detect+Slim'
      },
      {
        retailer: 'Sharaf DG',
        price: 1999,
        originalPrice: 2599,
        inStock: true,
        shippingNote: '2-year Dyson UAE warranty',
        url: 'https://uae.sharafdg.com/?q=Dyson%20V12%20Detect%20Slim'
      },
      {
        retailer: 'Jumbo',
        price: 2049,
        originalPrice: 2599,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.jumbo.ae/search?q=Dyson+V12'
      }
    ]
  },
  {
    slug: 'breville-barista-express-espresso',
    name: 'Breville Barista Express Espresso Machine (BES870)',
    brand: 'Breville',
    category: 'Home',
    description:
      'All-in-one bean-to-cup espresso machine with integrated conical burr grinder, PID temperature control, and manual microfoam steam wand.',
    imageUrl: '/images/products/breville-barista-express-espresso.svg',
    fallbackIcon: 'home',
    specs: ['Built-in burr grinder', 'PID temp control', '15-bar Italian pump', 'Steam wand'],
    popularity: 86,
    rating: 4.8,
    pattern: 'inflated-trap',
    retailers: [
      {
        retailer: 'Amazon.ae',
        price: 2399,
        originalPrice: 3199,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.amazon.ae/s?k=Breville+Barista+Express'
      },
      {
        retailer: 'Noon',
        price: 2449,
        originalPrice: 3199,
        inStock: true,
        shippingNote: 'Express shipping',
        url: 'https://www.noon.com/uae-en/search/?q=Breville%20Barista%20Express'
      },
      {
        retailer: 'Virgin Megastore',
        price: 2599,
        originalPrice: 3199,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.virginmegastore.ae/en/search/?text=Breville+Barista+Express'
      }
    ]
  },
  {
    slug: 'nintendo-switch-oled-white',
    name: 'Nintendo Switch OLED Model (White Joy-Con)',
    brand: 'Nintendo',
    category: 'Gaming',
    description:
      '7-inch vibrant OLED handheld and docked console with wide adjustable stand, 64GB internal storage, enhanced speakers, and wired LAN dock.',
    imageUrl: '/images/products/nintendo-switch-oled-white.svg',
    fallbackIcon: 'gaming',
    specs: ['7" OLED screen', '64GB storage', 'Wired LAN dock', 'Tabletop & TV mode'],
    popularity: 90,
    rating: 4.8,
    pattern: 'seasonal-dip',
    retailers: [
      {
        retailer: 'Noon',
        price: 979,
        originalPrice: 1299,
        inStock: true,
        shippingNote: 'Express delivery',
        url: 'https://www.noon.com/uae-en/search/?q=Nintendo%20Switch%20OLED'
      },
      {
        retailer: 'Amazon.ae',
        price: 999,
        originalPrice: 1299,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=Nintendo+Switch+OLED'
      },
      {
        retailer: 'Virgin Megastore',
        price: 1129,
        originalPrice: 1299,
        inStock: true,
        shippingNote: 'Store pickup today',
        url: 'https://www.virginmegastore.ae/en/search/?text=Nintendo+Switch+OLED'
      },
      {
        retailer: 'Carrefour UAE',
        price: 1149,
        originalPrice: 1299,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.carrefouruae.com/mafuae/en/v4/search?keyword=Nintendo+Switch+OLED'
      }
    ]
  },
  {
    slug: 'sony-playstation-5-slim-disc',
    name: 'Sony PlayStation 5 Slim Console (Disc Edition, 1TB)',
    brand: 'Sony',
    category: 'Gaming',
    description:
      'Slimmer PS5 chassis with detachable Ultra HD Blu-ray disc drive, ultra-high-speed 1TB custom SSD, ray tracing, and DualSense haptic controller.',
    imageUrl: '/images/products/sony-playstation-5-slim-disc.svg',
    fallbackIcon: 'gaming',
    specs: ['1TB NVMe SSD', '4K 120Hz output', 'Ultra HD Blu-ray', 'DualSense included'],
    popularity: 97,
    rating: 4.9,
    pattern: 'fair-price',
    retailers: [
      {
        retailer: 'Carrefour UAE',
        price: 1749,
        originalPrice: 2099,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.carrefouruae.com/mafuae/en/v4/search?keyword=PlayStation+5+Slim'
      },
      {
        retailer: 'Amazon.ae',
        price: 1779,
        originalPrice: 2099,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=PlayStation+5+Slim+Disc'
      },
      {
        retailer: 'Sharaf DG',
        price: 1849,
        originalPrice: 2099,
        inStock: true,
        shippingNote: 'Official MEA warranty',
        url: 'https://uae.sharafdg.com/?q=PlayStation%205%20Slim'
      },
      {
        retailer: 'Jumbo',
        price: 1899,
        originalPrice: 2099,
        inStock: true,
        shippingNote: 'Store pickup available',
        url: 'https://www.jumbo.ae/search?q=PlayStation+5+Slim'
      }
    ]
  },
  {
    slug: 'anker-prime-27650-power-bank',
    name: 'Anker Prime 27,650mAh 250W Laptop Power Bank',
    brand: 'Anker',
    category: 'Audio',
    description:
      'Airline-safe high-output power bank delivering up to 250W across dual USB-C ports and one USB-A port, with live smart watt display and app control.',
    imageUrl: '/images/products/anker-prime-27650-power-bank.svg',
    fallbackIcon: 'box',
    specs: ['27,650mAh (99.5Wh)', '250W total output', '140W single USB-C', 'Smart LCD display'],
    popularity: 79,
    rating: 4.7,
    pattern: 'genuine-low',
    retailers: [
      {
        retailer: 'Amazon.ae',
        price: 449,
        originalPrice: 649,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=Anker+Prime+27650'
      },
      {
        retailer: 'Noon',
        price: 479,
        originalPrice: 649,
        inStock: true,
        shippingNote: 'Express delivery',
        url: 'https://www.noon.com/uae-en/search/?q=Anker%20Prime%2027650'
      },
      {
        retailer: 'Virgin Megastore',
        price: 539,
        originalPrice: 649,
        inStock: true,
        shippingNote: 'Free over AED 200',
        url: 'https://www.virginmegastore.ae/en/search/?text=Anker+Prime+27650'
      }
    ]
  },
  {
    slug: 'philips-airfryer-xxl-connected',
    name: 'Philips 5000 Series Airfryer XXL Connected (7.2L)',
    brand: 'Philips',
    category: 'Home',
    description:
      'Family-size Rapid Air technology airfryer with 7.2L capacity, 16-in-1 cooking presets, NutriU Wi-Fi app monitoring, and dishwasher-safe basket.',
    imageUrl: '/images/products/philips-airfryer-xxl-connected.svg',
    fallbackIcon: 'home',
    specs: ['7.2L capacity', 'Rapid Air 2000W', '16 cooking modes', 'Wi-Fi app control'],
    popularity: 84,
    rating: 4.6,
    pattern: 'inflated-trap',
    retailers: [
      {
        retailer: 'Carrefour UAE',
        price: 549,
        originalPrice: 799,
        inStock: true,
        shippingNote: 'Free delivery',
        url: 'https://www.carrefouruae.com/mafuae/en/v4/search?keyword=Philips+Airfryer+XXL'
      },
      {
        retailer: 'Amazon.ae',
        price: 569,
        originalPrice: 799,
        inStock: true,
        shippingNote: 'Free Prime delivery',
        url: 'https://www.amazon.ae/s?k=Philips+Airfryer+XXL+7.2L'
      },
      {
        retailer: 'Sharaf DG',
        price: 599,
        originalPrice: 799,
        inStock: true,
        shippingNote: '2-year warranty',
        url: 'https://uae.sharafdg.com/?q=Philips%20Airfryer%20XXL'
      }
    ]
  }
];

module.exports = { SAMPLE_PRODUCTS };
