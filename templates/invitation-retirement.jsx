<Frame name="Retirement invitation" w={480} h={672} flex="col" bg="#142634">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" p={30} gap={22}>
    <Frame name="Honoree ⇄" w="fill" h="fill" flex="col" gap={12} justify="center">
      <Frame name="Guest of honor" w="fill" h="hug" flex="col" gap={12} justify="center">
        <Text name="Event" w="fill" font="DM Sans" weight={700} size={16} letterSpacing="16%" color="#FFC86C">RETIREMENT DINNER FOR</Text>
        <Text name="Name" w="fill" font="Bebas Neue" size={88} lineHeight="105%" color="#FFF6E5">FRANK LEE</Text>
      </Frame>
      <Rectangle name="Staff photo?" w="fill" h="fill" fills={[linearGradient([['#557A87', 0], ['#A3BABB', 0.5], ['#F2CC94', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
    </Frame>
    <Frame name="Dinner plans" w="fill" h="hug" flex="col" gap={18} justify="center">
      <Text name="Tribute?" w="fill" font="DM Sans" size={20} weight={500} lineHeight="130%" color="#FFF6E5">After 32 years in the classroom, Mr. Lee is handing in his chalk. Come raise a glass!</Text>
      <Frame name="Reservation" w="fill" h="hug" flex="row" items="center" gap={18} bg="#FFC86C" p={16}>
        <Text name="Date" font="Bebas Neue" size={54} lineHeight="105%" color="#142634">MAY 21</Text>
        <Frame name="Time and place" w="fill" h="hug" flex="col" gap={3}>
          <Text name="Time" w="fill" font="DM Sans" size={17} weight={800} color="#142634">Friday at 6 pm</Text>
          <Text name="Venue" w="fill" font="DM Sans" size={16} weight={700} color="#142634">Harbor Room</Text>
          <Text name="Address" w="fill" font="DM Sans" size={14} color="#142634">27 Wharf Lane, Boston</Text>
        </Frame>
      </Frame>
      <Text name="Price and RSVP" w="fill" font="DM Sans" size={15} weight={600} color="#FFF6E5">$28 per person · Call Ana by May 12 at (617) 555-0132</Text>
    </Frame>
  </Frame>
</Frame>
