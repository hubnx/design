<Frame name="Hair salon logo" w={1000} h={1000} flex="col" p={48} gap={24} justify="between" bg="#F6ECE7">
  <Frame name="Editorial kicker?" w="fill" h="hug" flex="row" items="center" gap={24}>
    <Text name="Studio kicker" size={18} font="Inter" weight={600} letterSpacing="18%" color="#8F3F37">MODERN HAIRCRAFT</Text>
    <Rectangle name="Top hairline" w="fill" h={1.5} bg="#D8BEB2" />
    <Text name="Established" size={18} font="Inter" weight={600} letterSpacing="18%" color="#8F3F37">EST. 2019</Text>
  </Frame>
  <Frame name="Salon lockup ⇄" w="fill" h="fill" flex="row" items="center" justify="center" gap={44}>
    <Frame name="Shears arch" w={216} h={240} roundedTL={108} roundedTR={108} roundedBL={20} roundedBR={20} flex="col" items="center" justify="center" p={24} fills={[linearGradient([['#F2D8CB', 0], ['#DFB6A3', 1]])]} stroke="#1E1B18" strokeWidth={2.5}>
      <Vector name="Salon shears" w={104} h={124} bg="#1E1B18" fillRule="evenodd" d="M72 86 L24 8 C19 13 21 22 27 32 L61 88 Z M32 86 L80 8 C85 13 83 22 77 32 L43 88 Z M52 57 A5 5 0 1 0 52.01 57 Z M30 82 A18 18 0 1 1 29.99 82 Z M30 90 A10 10 0 1 0 30.01 90 Z M74 82 A18 18 0 1 1 73.99 82 Z M74 90 A10 10 0 1 0 74.01 90 Z" />
    </Frame>
    <Frame name="Wordmark stack" w="hug" h="hug" flex="col" items="start" justify="center" gap={14}>
      <Text name="Brand name" size={104} font="Playfair Display" weight={600} italic lineHeight="98%" color="#1E1B18">Marlowe</Text>
      <Text name="Specialty" size={24} font="Inter" weight={600} letterSpacing="20%" color="#8F3F37">HAIR &amp; COLOUR STUDIO</Text>
      <Rectangle name="Accent rule?" w={96} h={2} bg="#8F3F37" />
      <Text name="Tagline?" size={20} font="Inter" weight={400} color="#4A3F3A">Cut, gloss &amp; botanical care</Text>
    </Frame>
  </Frame>
  <Frame name="Address footer" w="fill" h="hug" flex="row" justify="between" items="center" gap={16} pt={16}>
    <Text name="Location" size={18} font="Inter" weight={600} letterSpacing="16%" color="#1E1B18">SOUTH CONGRESS · AUSTIN, TX</Text>
    <Text name="Phone" size={18} font="Inter" weight={500} letterSpacing="10%" color="#4A3F3A">(512) 555-0148</Text>
  </Frame>
</Frame>
