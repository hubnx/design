<Frame name="Film festival poster" w={1056} h={1632} flex="col" p={56} gap={28} bg="#F6F2EA">
  <Frame name="Masthead" w="fill" h="hug" flex="row" justify="between" items="center" gap={20}>
    <Text name="Organizer" size={20} font="Inter" weight={700} letterSpacing={3} color="#B52816">RIVERMOUTH FILM SOCIETY</Text>
    <Text name="Dates" size={20} font="Inter" weight={700} letterSpacing={2} color="#181715">OCT 7–10, 2027</Text>
  </Frame>
  <Frame name="Showcase ⇄" w="fill" h="fill" flex="col" gap={28}>
    <Rectangle name="Festival still?" w="fill" h="fill" rounded={18} fills={[linearGradient([['#1C1917', 0], ['#B52816', 0.52], ['#F6D365', 1]], { transform: [[0.85, 0.5, 0], [-0.5, 0.85, 0.25]] })]} />
    <Frame name="Billing" w="fill" h="hug" flex="col" gap={22} justify="center">
      <Frame name="Title row ⇄" w="fill" h="hug" flex="row" gap={24} items="center">
        <Frame name="Title block" w="fill" h="hug" flex="col" gap={10}>
          <Text name="Event name" w="fill" size={82} font="Playfair Display" weight={700} lineHeight="98%" color="#181715">Rivermouth Film Festival</Text>
          <Text name="Tagline?" w="fill" size={24} font="Playfair Display" weight={400} italic color="#4A453E">36 independent features, shorts and director Q&amp;As across four evenings</Text>
        </Frame>
        <Frame name="Pass stamp" w="hug" h="hug" flex="col" px={28} py={22} gap={4} rounded={16} bg="#B52816" items="center" justify="center">
          <Text name="Pass label" size={16} font="Inter" weight={700} letterSpacing={2} color="#FFFDF9">FESTIVAL PASSES</Text>
          <Text name="Price" size={50} font="Bebas Neue" weight={400} lineHeight="100%" color="#FFFDF9">FROM $45</Text>
          <Text name="Single ticket" size={17} font="Inter" weight={600} color="#FFFDF9">Single film $14</Text>
        </Frame>
      </Frame>
      <Frame name="Lineup?" w="fill" h="hug" flex="row" gap={16}>
        <Frame name="Opening card" w="fill" h="hug" flex="col" p={20} gap={4} rounded={14} bg="#EAE2D3">
          <Text name="Opening label" w="fill" size={16} font="Inter" weight={700} letterSpacing={2} color="#B52816">OPENING NIGHT</Text>
          <Text name="Opening title" w="fill" size={22} font="Playfair Display" weight={700} color="#181715">Harbor of Glass</Text>
        </Frame>
        <Frame name="Docs card" w="fill" h="hug" flex="col" p={20} gap={4} rounded={14} bg="#EAE2D3">
          <Text name="Docs label" w="fill" size={16} font="Inter" weight={700} letterSpacing={2} color="#B52816">DOCUMENTARY</Text>
          <Text name="Docs title" w="fill" size={22} font="Playfair Display" weight={700} color="#181715">North Sea Voices</Text>
        </Frame>
        <Frame name="Closing card" w="fill" h="hug" flex="col" p={20} gap={4} rounded={14} bg="#EAE2D3">
          <Text name="Closing label" w="fill" size={16} font="Inter" weight={700} letterSpacing={2} color="#B52816">CLOSING GALA</Text>
          <Text name="Closing title" w="fill" size={22} font="Playfair Display" weight={700} color="#181715">The Salt Line</Text>
        </Frame>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" px={28} py={22} gap={20} rounded={16} bg="#181715">
    <Frame name="Venue block" w="fill" h="hug" flex="col" gap={4}>
      <Text name="Venue" w="fill" size={22} font="Inter" weight={700} color="#F6F2EA">Rivermouth Cinema &amp; Guild Hall · 74 Wharf Rd</Text>
      <Text name="Showtimes" w="fill" size={19} font="Inter" weight={500} color="#F6D365">Oct 7–10 · Screenings 1:00 – 10:30 pm</Text>
    </Frame>
    <Text name="Website" size={22} font="Inter" weight={700} color="#F6D365">rivermouthfilm.example</Text>
  </Frame>
</Frame>
