<Frame name="Baptism invitation" w={480} h={672} flex="col" bg="#F2F6FD">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" px={34} py={28} gap={19}>
    <Frame name="Dedication ⇄" w="fill" h="fill" flex="col" gap={18} justify="center">
      <Frame name="Child" w="fill" h="hug" flex="col" justify="center" gap={6}>
        <Text name="Event" w="fill" textAlign="center" font="DM Sans" size={15} weight={700} letterSpacing="20%" color="#465A86">THE BAPTISM OF</Text>
        <Text name="Name" w="fill" textAlign="center" font="Lora" size={52} lineHeight="120%" color="#23385E">Elio Bennett</Text>
      </Frame>
      <Ellipse name="Baby photo?" w="fill" h="fill" minH={60} fills={[linearGradient([['#B4C5E5', 0], ['#E0E5F3', 0.52], ['#FADBBE', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
    </Frame>
    <Frame name="Ceremony" w="fill" h="hug" flex="col" gap={18} items="center" justify="center">
      <Frame name="Cross decoration?" w="fill" h="hug" flex="row" items="center" gap={20}>
        <Rectangle name="Left rule" w="fill" h={1} bg="#B1905D" />
        <Vector name="Cross" w={30} h={42} bg="#94703B" d="M13 0H17V12H30V16H17V42H13V16H0V12H13Z" />
        <Rectangle name="Right rule" w="fill" h={1} bg="#B1905D" />
      </Frame>
      <Frame name="Service" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Date and time" w="fill" textAlign="center" font="DM Sans" size={17} weight={600} color="#465A86">Sunday, May 16 at 10 am</Text>
        <Text name="Church" w="fill" textAlign="center" font="Lora" size={27} color="#23385E">St. Anne’s Chapel</Text>
        <Text name="Address" w="fill" textAlign="center" font="DM Sans" size={16} color="#23385E">28 Lantern Street, Providence</Text>
      </Frame>
      <Text name="RSVP" w="fill" textAlign="center" font="DM Sans" size={15} weight={600} color="#465A86">Please call Ada by May 9 · (401) 555-0162</Text>
    </Frame>
  </Frame>
</Frame>
