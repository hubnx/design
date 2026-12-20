<Frame name="Movie night poster" w={1056} h={1632} flex="col" p={52} gap={28} bg="#1C0D14">
  <Frame name="Marquee frame" w="fill" h="fill" flex="col" p={48} gap={36} rounded={24} bg="#1C0D14" stroke="#F5D0A9" strokeWidth={3}>
    <Frame name="Header" w="fill" h="hug" flex="col" gap={18} items="center">
      <Text name="Kicker?" w="fill" size={22} font="Montserrat" weight={700} letterSpacing={4} textAlign="center" color="#F5D0A9">NEIGHBOURHOOD OUTDOOR CINEMA</Text>
      <Text name="Headline" w="fill" size={92} font="Playfair Display" weight={700} lineHeight="102%" textAlign="center" color="#FDF6E9">Moonlight over Cedar Bay</Text>
      <Text name="Tagline?" w="fill" size={28} font="Lora" weight={400} italic textAlign="center" color="#E7D5C4">A classic summer comedy under the stars · Rated PG · 104 min</Text>
    </Frame>
    <Rectangle name="Screen photo?" w="fill" h="fill" rounded={20} bg={radialGradient([['#F59E0B', 0], ['#9F1239', 0.55], ['#31102F', 1]])} />
    <Frame name="Showtime ⇄" w="fill" h="hug" flex="row" gap={28}>
      <Frame name="When" w="fill" h="hug" flex="col" gap={8} p={28} rounded={18} bg="#2A141F">
        <Text name="When label" w="fill" size={18} font="Montserrat" weight={700} letterSpacing={3} color="#F5D0A9">SHOWTIME</Text>
        <Text name="Date" w="fill" size={32} font="Playfair Display" weight={700} color="#FDF6E9">Saturday, July 18</Text>
        <Text name="Hours" w="fill" size={22} font="Lora" weight={400} color="#E7D5C4">Lawn 7:30 pm · Film 8:45 pm</Text>
      </Frame>
      <Frame name="Bring?" w="fill" h="hug" flex="col" gap={8} p={28} rounded={18} bg="#2A141F">
        <Text name="Bring label" w="fill" size={18} font="Montserrat" weight={700} letterSpacing={3} color="#F5D0A9">WHAT TO BRING</Text>
        <Text name="Seating" w="fill" size={32} font="Playfair Display" weight={700} color="#FDF6E9">Blankets & chairs</Text>
        <Text name="Snacks" w="fill" size={22} font="Lora" weight={400} color="#E7D5C4">Fresh popcorn $3 · Hot cocoa $2</Text>
      </Frame>
    </Frame>
    <Frame name="Ticket bar" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={24} rounded={16} bg="#9F1239">
      <Text name="Venue" size={24} font="Montserrat" weight={700} color="#FDF6E9">Cedar Park Amphitheatre · North Lawn</Text>
      <Text name="Admission" size={24} font="Montserrat" weight={700} color="#FDF6E9">Free admission</Text>
    </Frame>
  </Frame>
</Frame>
